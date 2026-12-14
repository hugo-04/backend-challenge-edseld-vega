import { Inject, Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { ProviderOutcome } from '../../application/ports/confirmation-provider';
import { PendingConfirmation } from '../../application/ports/confirmation-queue';
import { ConfirmClaimUseCase } from '../../application/use-cases/confirmation/confirm-claim.use-case';
import { LeasePendingConfirmationsUseCase } from '../../application/use-cases/confirmation/lease-pending-confirmations.use-case';
import { APP_CONFIG, AppConfig } from '../../infrastructure/config/app-config';
import { sleep } from '../../shared/sleep';

const BUSY_PAUSE_MS = 50;

/** Concurrencia y breaker los aplica el proveedor vía availableCapacity(). */
@Injectable()
export class ConfirmationDispatcherJob implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(ConfirmationDispatcherJob.name);
  private readonly inFlight = new Set<Promise<void>>();
  private running = false;
  private loop?: Promise<void>;

  constructor(
    private readonly leasePending: LeasePendingConfirmationsUseCase,
    private readonly confirmClaim: ConfirmClaimUseCase,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  onApplicationBootstrap(): void {
    if (this.config.role === 'api') return;
    this.running = true;
    this.loop = this.run();
    this.logger.log(`Dispatcher de confirmaciones iniciado (concurrencia máxima ${this.config.provider.maxConcurrency})`);
  }

  async onApplicationShutdown(): Promise<void> {
    this.running = false;
    await this.loop;
    // Lo que no termine, lo retoma otra instancia al vencer el arriendo.
    await this.drain();
  }

  async tick(): Promise<number> {
    let leased: PendingConfirmation[];
    try {
      leased = await this.leasePending.execute();
    } catch (err) {
      this.logger.error(`No se pudo leer la cola de confirmaciones: ${(err as Error).message}`);
      return 0;
    }
    for (const item of leased) {
      const task = this.process(item).finally(() => this.inFlight.delete(task));
      this.inFlight.add(task);
    }
    return leased.length;
  }

  async drain(): Promise<void> {
    while (this.inFlight.size > 0) await Promise.allSettled([...this.inFlight]);
  }

  private async run(): Promise<void> {
    while (this.running) {
      const taken = await this.tick();
      await sleep(taken > 0 ? BUSY_PAUSE_MS : this.config.worker.pollMs);
    }
  }

  private async process(item: PendingConfirmation): Promise<void> {
    try {
      this.logOutcome(item, await this.confirmClaim.execute(item));
    } catch (err) {
      // El arriendo vence y se reintenta con el mismo claim_ref (seguro por el 409).
      this.logger.error(`Error procesando el reclamo ${item.claimId}: ${(err as Error).message}`);
    }
  }

  private logOutcome(item: PendingConfirmation, outcome: ProviderOutcome): void {
    switch (outcome.kind) {
      case 'CONFIRMED':
        this.logger.log(`Reclamo ${item.claimId} CONFIRMED`);
        break;
      case 'REJECTED':
        this.logger.log(`Reclamo ${item.claimId} FAILED (rechazado por el proveedor); cupo en cuarentena`);
        break;
      case 'RETRY':
        this.logger.warn(`Reclamo ${item.claimId}: ${outcome.cause} (${outcome.detail}); se reintentará (intento ${item.attempt})`);
        break;
    }
  }
}
