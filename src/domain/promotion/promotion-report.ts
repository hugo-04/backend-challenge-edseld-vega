export interface ClaimCounts {
  confirmed: number;
  /** Incluye reasignados. */
  pending: number;
  pendingReassigned: number;
  waiting: number;
  failed: number;
  failedRejectedByProvider: number;
  failedPromotionExpired: number;
}

export interface SlotCounts {
  total: number;
  free: number;
  held: number;
  confirmed: number;
  quarantine: number;
}

export interface PromotionCounts {
  claims: ClaimCounts;
  slots: SlotCounts;
}
