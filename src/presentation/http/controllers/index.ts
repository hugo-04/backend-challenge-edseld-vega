import { ClaimsController } from './claims.controller';
import { HealthController } from './health.controller';
import { PromotionsController } from './promotions.controller';

export const HTTP_CONTROLLERS = [PromotionsController, ClaimsController, HealthController];

export { ClaimsController, HealthController, PromotionsController };
