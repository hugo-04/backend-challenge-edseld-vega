export enum ClaimStatus {
  PENDING = 'PENDING',
  CONFIRMED = 'CONFIRMED',
  WAITING = 'WAITING',
  FAILED = 'FAILED',
}

export enum FailureReason {
  REJECTED_BY_PROVIDER = 'REJECTED_BY_PROVIDER',
  PROMOTION_EXPIRED = 'PROMOTION_EXPIRED',
}

const FINAL_STATUSES: ReadonlySet<ClaimStatus> = new Set([ClaimStatus.CONFIRMED, ClaimStatus.FAILED]);

export function isFinalStatus(status: ClaimStatus): boolean {
  return FINAL_STATUSES.has(status);
}

export interface ClaimSnapshot {
  id: string;
  promotionId: string;
  userId: string;
  status: ClaimStatus;
  reassigned: boolean;
  failureReason: FailureReason | null;
  waitlistPosition: number | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Las transiciones de estado son atómicas y ocurren en la base (bloqueos de fila). */
export class Claim {
  constructor(
    readonly id: string,
    readonly promotionId: string,
    readonly userId: string,
    readonly status: ClaimStatus,
    readonly reassigned: boolean,
    readonly failureReason: FailureReason | null,
    /** 1 = el siguiente. */
    readonly waitlistPosition: number | null,
    readonly createdAt: Date,
    readonly updatedAt: Date,
  ) {}

  static restore(s: ClaimSnapshot): Claim {
    return new Claim(
      s.id,
      s.promotionId,
      s.userId,
      s.status,
      s.reassigned,
      s.failureReason,
      s.waitlistPosition,
      s.createdAt,
      s.updatedAt,
    );
  }

  toSnapshot(): ClaimSnapshot {
    return {
      id: this.id,
      promotionId: this.promotionId,
      userId: this.userId,
      status: this.status,
      reassigned: this.reassigned,
      failureReason: this.failureReason,
      waitlistPosition: this.waitlistPosition,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
    };
  }

  /** claim_ref del proveedor (idempotencia). */
  get claimRef(): string {
    return this.id;
  }

  isFinal(): boolean {
    return isFinalStatus(this.status);
  }
}
