import { SlotLifecycleRepository } from '../../ports/slot-lifecycle.repository';

export interface MaintenanceReport {
  expired: number;
  reassigned: number;
  freed: number;
  rebalanced: number;
}

/** Vence la espera, libera cuarentenas (FIFO) y asigna cupos libres; de a uno (transacciones cortas). */
export class RunSlotMaintenanceUseCase {
  constructor(
    private readonly slots: SlotLifecycleRepository,
    private readonly maxPerRun = 500,
  ) {}

  async execute(): Promise<MaintenanceReport> {
    const expired = await this.slots.expireWaitingClaims();

    let reassigned = 0;
    let freed = 0;
    for (let i = 0; i < this.maxPerRun; i++) {
      const result = await this.slots.releaseOneQuarantinedSlot();
      if (result === 'REASSIGNED') reassigned++;
      else if (result === 'FREED') freed++;
      else break;
    }

    let rebalanced = 0;
    while (rebalanced < this.maxPerRun && (await this.slots.assignOneFreeSlotToWaiting())) rebalanced++;

    return { expired, reassigned, freed, rebalanced };
  }
}
