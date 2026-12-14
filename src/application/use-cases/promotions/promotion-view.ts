import { Promotion } from '../../../domain/promotion/promotion';
import { PromotionCounts } from '../../../domain/promotion/promotion-report';

export interface PromotionView {
  promotion: Promotion;
  active: boolean;
}

export interface PromotionReportView extends PromotionCounts {
  promotion: PromotionView;
}
