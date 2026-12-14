export interface PendingConfirmation {
  claimId: string;
  promotionId: string;
  userId: string;
  /** Empieza en 1 e incluye este. */
  attempt: number;
}

/** La cola es la tabla de reclamos; todas las operaciones son idempotentes. */
export abstract class ConfirmationQueue {
  /** Arrienda por `leaseMs`; si el proceso muere, otra instancia lo retoma. */
  abstract lease(limit: number, leaseMs: number): Promise<PendingConfirmation[]>;

  abstract markConfirmed(claimId: string): Promise<boolean>;

  abstract markRejected(claimId: string, quarantineSeconds: number): Promise<boolean>;

  abstract scheduleRetry(claimId: string, delayMs: number, reason: string): Promise<void>;
}
