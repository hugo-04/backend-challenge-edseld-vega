import { PojosMetadataMap } from '@automapper/pojos';
import { ClaimSnapshot } from '../../../domain/claim/claim';
import { PromotionSnapshot } from '../../../domain/promotion/promotion';
import { ClaimOrmEntity } from '../entities/claim.orm-entity';
import { PromotionOrmEntity } from '../entities/promotion.orm-entity';

// Strings con prefijo: el registro de pojos es global y en la 8.8.1 createMap no acepta símbolos.
export const PersistenceModels = {
  PromotionOrm: 'persistence.PromotionOrmEntity',
  PromotionSnapshot: 'persistence.PromotionSnapshot',
  ClaimOrm: 'persistence.ClaimOrmEntity',
  ClaimSnapshot: 'persistence.ClaimSnapshot',
} as const;

// Solo los campos que se mapean por convención; el resto se declara en los perfiles.
export function registerPersistenceMetadata(): void {
  PojosMetadataMap.create<PromotionOrmEntity>(PersistenceModels.PromotionOrm, {
    id: String,
    name: String,
    totalSlots: Number,
    startsAt: Date,
    endsAt: Date,
  });
  PojosMetadataMap.create<PromotionSnapshot>(PersistenceModels.PromotionSnapshot, {
    id: String,
    name: String,
    totalSlots: Number,
    startsAt: Date,
    endsAt: Date,
  });
  PojosMetadataMap.create<ClaimOrmEntity>(PersistenceModels.ClaimOrm, {
    id: String,
    promotionId: String,
    userId: String,
    status: String,
    reassigned: Boolean,
    createdAt: Date,
    updatedAt: Date,
  });
  PojosMetadataMap.create<ClaimSnapshot>(PersistenceModels.ClaimSnapshot, {
    id: String,
    promotionId: String,
    userId: String,
    status: String,
    reassigned: Boolean,
    createdAt: Date,
    updatedAt: Date,
  });
}
