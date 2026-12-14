import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PromotionReportReader } from '../../../application/ports/promotion.repository';
import { ClaimStatus, FailureReason } from '../../../domain/claim/claim';
import { ClaimCounts, PromotionCounts, SlotCounts } from '../../../domain/promotion/promotion-report';
import { SlotStatus } from '../../../domain/promotion/slot-status';
import { ClaimOrmEntity } from '../entities/claim.orm-entity';
import { SlotOrmEntity } from '../entities/slot.orm-entity';

export interface ClaimGroupRow {
  status: ClaimStatus;
  reassigned: boolean;
  failureReason: FailureReason | null;
  count: number;
}

export interface SlotGroupRow {
  status: SlotStatus;
  count: number;
}

export function foldClaimCounts(rows: ClaimGroupRow[]): ClaimCounts {
  const counts: ClaimCounts = {
    confirmed: 0,
    pending: 0,
    pendingReassigned: 0,
    waiting: 0,
    failed: 0,
    failedRejectedByProvider: 0,
    failedPromotionExpired: 0,
  };
  for (const row of rows) {
    const n = Number(row.count);
    switch (row.status) {
      case ClaimStatus.CONFIRMED:
        counts.confirmed += n;
        break;
      case ClaimStatus.PENDING:
        counts.pending += n;
        if (row.reassigned) counts.pendingReassigned += n;
        break;
      case ClaimStatus.WAITING:
        counts.waiting += n;
        break;
      case ClaimStatus.FAILED:
        counts.failed += n;
        break;
    }
    if (row.failureReason === FailureReason.REJECTED_BY_PROVIDER) counts.failedRejectedByProvider += n;
    if (row.failureReason === FailureReason.PROMOTION_EXPIRED) counts.failedPromotionExpired += n;
  }
  return counts;
}

export function foldSlotCounts(rows: SlotGroupRow[]): SlotCounts {
  const counts: SlotCounts = { total: 0, free: 0, held: 0, confirmed: 0, quarantine: 0 };
  const field: Record<SlotStatus, keyof Omit<SlotCounts, 'total'>> = {
    [SlotStatus.FREE]: 'free',
    [SlotStatus.HELD]: 'held',
    [SlotStatus.CONFIRMED]: 'confirmed',
    [SlotStatus.QUARANTINE]: 'quarantine',
  };
  for (const row of rows) {
    const n = Number(row.count);
    counts.total += n;
    counts[field[row.status]] += n;
  }
  return counts;
}

@Injectable()
export class PostgresPromotionReportReader extends PromotionReportReader {
  constructor(
    @InjectRepository(ClaimOrmEntity) private readonly claims: Repository<ClaimOrmEntity>,
    @InjectRepository(SlotOrmEntity) private readonly slots: Repository<SlotOrmEntity>,
  ) {
    super();
  }

  async countsFor(promotionId: string): Promise<PromotionCounts> {
    const [claimRows, slotRows] = await Promise.all([
      this.claims
        .createQueryBuilder('c')
        .select('c.status', 'status')
        .addSelect('c.reassigned', 'reassigned')
        .addSelect('c.failureReason', 'failureReason')
        .addSelect('COUNT(*)::int', 'count')
        .where('c.promotionId = :promotionId', { promotionId })
        .groupBy('c.status')
        .addGroupBy('c.reassigned')
        .addGroupBy('c.failureReason')
        .getRawMany<ClaimGroupRow>(),
      this.slots
        .createQueryBuilder('s')
        .select('s.status', 'status')
        .addSelect('COUNT(*)::int', 'count')
        .where('s.promotionId = :promotionId', { promotionId })
        .groupBy('s.status')
        .getRawMany<SlotGroupRow>(),
    ]);
    return { claims: foldClaimCounts(claimRows), slots: foldSlotCounts(slotRows) };
  }
}
