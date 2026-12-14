import { Promotion } from '../../domain/promotion/promotion';
import { PromotionCounts } from '../../domain/promotion/promotion-report';

export abstract class PromotionRepository {
  /** Guarda la promoción y sus N cupos de forma atómica. */
  abstract save(promotion: Promotion): Promise<void>;

  abstract findById(id: string): Promise<Promotion | null>;
}

export abstract class PromotionReportReader {
  abstract countsFor(promotionId: string): Promise<PromotionCounts>;
}
