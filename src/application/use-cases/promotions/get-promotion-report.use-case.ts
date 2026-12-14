import { PromotionReportReader } from '../../ports/promotion.repository';
import { GetPromotionUseCase } from './get-promotion.use-case';
import { PromotionReportView } from './promotion-view';

export class GetPromotionReportUseCase {
  constructor(
    private readonly getPromotion: GetPromotionUseCase,
    private readonly reports: PromotionReportReader,
  ) {}

  async execute(promotionId: string): Promise<PromotionReportView> {
    const promotion = await this.getPromotion.execute(promotionId);
    const counts = await this.reports.countsFor(promotionId);
    return { promotion, ...counts };
  }
}
