import { Claim, ClaimStatus, FailureReason } from '../../../src/domain/claim/claim';
import { Promotion } from '../../../src/domain/promotion/promotion';
import { PromotionReportView } from '../../../src/application/use-cases/promotions/promotion-view';

export const PROMO_ID = '6b1f9a3e-6c2d-4a8e-9f0a-2a1b3c4d5e6f';
export const CLAIM_ID = '0f8c2a6e-3b7d-4f1e-a2c9-7d5e6f8a9b0c';

export function aPromotion(): Promotion {
  return Promotion.restore({
    id: PROMO_ID,
    name: 'Navidad 2026',
    totalSlots: 500,
    startsAt: new Date('2026-12-24T15:00:00.000Z'),
    endsAt: new Date('2026-12-24T17:00:00.000Z'),
  });
}

export function aClaim(overrides: Partial<{ status: ClaimStatus; failureReason: FailureReason | null; waitlistPosition: number | null }> = {}): Claim {
  return new Claim(
    CLAIM_ID,
    PROMO_ID,
    'u-1029',
    overrides.status ?? ClaimStatus.PENDING,
    false,
    overrides.failureReason ?? null,
    overrides.waitlistPosition ?? null,
    new Date('2026-12-24T15:00:01.123Z'),
    new Date('2026-12-24T15:00:02.456Z'),
  );
}

export function aReport(): PromotionReportView {
  return {
    promotion: { promotion: aPromotion(), active: true },
    claims: {
      confirmed: 480,
      pending: 15,
      pendingReassigned: 3,
      waiting: 1200,
      failed: 7,
      failedRejectedByProvider: 7,
      failedPromotionExpired: 0,
    },
    slots: { total: 500, free: 0, held: 15, confirmed: 480, quarantine: 5 },
  };
}
