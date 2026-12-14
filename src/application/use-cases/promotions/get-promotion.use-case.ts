import { PromotionNotFoundError } from '../../../domain/promotion/promotion.errors';
import { Clock } from '../../ports/clock';
import { PromotionRepository } from '../../ports/promotion.repository';
import { PromotionView } from './promotion-view';

export class GetPromotionUseCase {
  constructor(
    private readonly promotions: PromotionRepository,
    private readonly clock: Clock,
  ) {}

  async execute(promotionId: string): Promise<PromotionView> {
    const promotion = await this.promotions.findById(promotionId);
    if (!promotion) throw new PromotionNotFoundError(promotionId);
    return { promotion, active: promotion.isActiveAt(await this.clock.now()) };
  }
}
