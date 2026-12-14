import { NewPromotion, Promotion } from '../../../domain/promotion/promotion';
import { Clock } from '../../ports/clock';
import { PromotionRepository } from '../../ports/promotion.repository';
import { PromotionView } from './promotion-view';

export type CreatePromotionCommand = NewPromotion;

export class CreatePromotionUseCase {
  constructor(
    private readonly promotions: PromotionRepository,
    private readonly clock: Clock,
  ) {}

  async execute(command: CreatePromotionCommand): Promise<PromotionView> {
    const now = await this.clock.now();
    const promotion = Promotion.create(command, now);
    await this.promotions.save(promotion);
    return { promotion, active: promotion.isActiveAt(now) };
  }
}
