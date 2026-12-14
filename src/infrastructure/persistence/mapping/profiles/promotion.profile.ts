import { createMap, MappingProfile } from '@automapper/core';
import { PromotionSnapshot } from '../../../../domain/promotion/promotion';
import { PromotionOrmEntity } from '../../entities/promotion.orm-entity';
import { PersistenceModels } from '../persistence-models';

// Por convención; created_at lo pone Postgres y no existe en el dominio.
export const promotionProfile: MappingProfile = (mapper) => {
  createMap<PromotionOrmEntity, PromotionSnapshot>(mapper, PersistenceModels.PromotionOrm, PersistenceModels.PromotionSnapshot);
  createMap<PromotionSnapshot, PromotionOrmEntity>(mapper, PersistenceModels.PromotionSnapshot, PersistenceModels.PromotionOrm);
};
