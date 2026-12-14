import { addProfile, createMapper, Mapper } from '@automapper/core';
import { pojos } from '@automapper/pojos';
import { Injectable } from '@nestjs/common';
import { Claim, ClaimSnapshot } from '../../../domain/claim/claim';
import { Promotion, PromotionSnapshot } from '../../../domain/promotion/promotion';
import { ClaimOrmEntity } from '../entities/claim.orm-entity';
import { PromotionOrmEntity } from '../entities/promotion.orm-entity';
import { PersistenceModels, registerPersistenceMetadata } from './persistence-models';
import { ClaimMappingArgs, claimProfile } from './profiles/claim.profile';
import { promotionProfile } from './profiles/promotion.profile';

// pojos no exige decoradores, así el dominio no depende de automapper; se reconstruye con restore().
@Injectable()
export class PersistenceMapper {
  private readonly mapper: Mapper;

  constructor() {
    registerPersistenceMetadata();
    this.mapper = createMapper({ strategyInitializer: pojos() });
    addProfile(this.mapper, promotionProfile);
    addProfile(this.mapper, claimProfile);
  }

  toPromotion(orm: PromotionOrmEntity): Promotion {
    const snapshot = this.mapper.map<PromotionOrmEntity, PromotionSnapshot>(
      orm,
      PersistenceModels.PromotionOrm,
      PersistenceModels.PromotionSnapshot,
    );
    return Promotion.restore(snapshot);
  }

  toPromotionOrm(promotion: Promotion): PromotionOrmEntity {
    return this.mapper.map<PromotionSnapshot, PromotionOrmEntity>(
      promotion.toSnapshot(),
      PersistenceModels.PromotionSnapshot,
      PersistenceModels.PromotionOrm,
    );
  }

  toClaim(orm: ClaimOrmEntity, waitlistPosition: number | null): Claim {
    const snapshot = this.mapper.map<ClaimOrmEntity, ClaimSnapshot>(
      orm,
      PersistenceModels.ClaimOrm,
      PersistenceModels.ClaimSnapshot,
      { extraArgs: (): ClaimMappingArgs => ({ waitlistPosition }) },
    );
    return Claim.restore(snapshot);
  }
}
