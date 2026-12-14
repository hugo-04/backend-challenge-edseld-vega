export type QuarantineReleaseResult =
  /** Pasó al primero en espera (FIFO). */
  | 'REASSIGNED'
  | 'FREED'
  | 'NONE'
  /** Otra instancia está moviendo cupos. */
  | 'BUSY';

export abstract class SlotLifecycleRepository {
  abstract expireWaitingClaims(): Promise<number>;

  abstract releaseOneQuarantinedSlot(): Promise<QuarantineReleaseResult>;

  /** Red de seguridad ante carreras. */
  abstract assignOneFreeSlotToWaiting(): Promise<boolean>;
}
