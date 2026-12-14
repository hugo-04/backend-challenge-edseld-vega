import { ClaimStatus, FailureReason } from '../../../../src/domain/claim/claim';
import { SlotStatus } from '../../../../src/domain/promotion/slot-status';
import {
  foldClaimCounts,
  foldSlotCounts,
} from '../../../../src/infrastructure/persistence/repositories/postgres-promotion-report.reader';

describe('Plegado del reporte (GROUP BY → conteos)', () => {
  it('reclamos: separa pendientes reasignados y fallidos por motivo', () => {
    expect(
      foldClaimCounts([
        { status: ClaimStatus.CONFIRMED, reassigned: false, failureReason: null, count: 480 },
        { status: ClaimStatus.CONFIRMED, reassigned: true, failureReason: null, count: 2 },
        { status: ClaimStatus.PENDING, reassigned: false, failureReason: null, count: 12 },
        { status: ClaimStatus.PENDING, reassigned: true, failureReason: null, count: 3 },
        { status: ClaimStatus.WAITING, reassigned: false, failureReason: null, count: 1200 },
        { status: ClaimStatus.FAILED, reassigned: false, failureReason: FailureReason.REJECTED_BY_PROVIDER, count: 6 },
        { status: ClaimStatus.FAILED, reassigned: true, failureReason: FailureReason.REJECTED_BY_PROVIDER, count: 1 },
        { status: ClaimStatus.FAILED, reassigned: false, failureReason: FailureReason.PROMOTION_EXPIRED, count: 4 },
      ]),
    ).toEqual({
      confirmed: 482,
      pending: 15,
      pendingReassigned: 3,
      waiting: 1200,
      failed: 11,
      failedRejectedByProvider: 7,
      failedPromotionExpired: 4,
    });
  });

  it('reclamos: sin filas todo es 0', () => {
    expect(Object.values(foldClaimCounts([])).every((n) => n === 0)).toBe(true);
  });

  it('cupos: el total es la suma de los estados (acepta count como string)', () => {
    expect(
      foldSlotCounts([
        { status: SlotStatus.CONFIRMED, count: 480 },
        { status: SlotStatus.HELD, count: 15 },
        { status: SlotStatus.QUARANTINE, count: '5' as unknown as number },
      ]),
    ).toEqual({ total: 500, free: 0, held: 15, confirmed: 480, quarantine: 5 });
  });
});
