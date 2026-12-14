import { Inject, Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import {
  MaintenanceReport,
  RunSlotMaintenanceUseCase,
} from '../../application/use-cases/maintenance/run-slot-maintenance.use-case';
import { APP_CONFIG, AppConfig } from '../../infrastructure/config/app-config';
import { sleep } from '../../shared/sleep';

/** Loop con sleep (no setInterval) para que las vueltas no se solapen. */
@Injectable()
export class SlotMaintenanceJob implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(SlotMaintenanceJob.name);
  private running = false;
  private loop?: Promise<void>;

  constructor(
    private readonly maintenance: RunSlotMaintenanceUseCase,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  onApplicationBootstrap(): void {
    if (this.config.role === 'api') return;
    this.running = true;
    this.loop = this.run();
  }

  async onApplicationShutdown(): Promise<void> {
    this.running = false;
    await this.loop;
  }

  async tick(): Promise<MaintenanceReport> {
    const report = await this.maintenance.execute();
    if (report.expired > 0) {
      this.logger.log(`${report.expired} reclamos en espera pasaron a FAILED por fin de vigencia`);
    }
    if (report.reassigned + report.freed + report.rebalanced > 0) {
      this.logger.log(
        `Cuarentena: ${report.reassigned} reasignados, ${report.freed} liberados; ${report.rebalanced} asignados desde la espera`,
      );
    }
    return report;
  }

  private async run(): Promise<void> {
    while (this.running) {
      try {
        await this.tick();
      } catch (err) {
        this.logger.error(`Fallo en el mantenimiento de cupos: ${(err as Error).message}`);
      }
      await sleep(this.config.worker.schedulerIntervalMs);
    }
  }
}
