import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { PromotionRepository } from '../../../application/ports/promotion.repository';
import { Promotion } from '../../../domain/promotion/promotion';
import { PromotionOrmEntity } from '../entities/promotion.orm-entity';
import { PersistenceMapper } from '../mapping/persistence.mapper';
import { CREATE_PROMOTION_SLOTS } from '../native-sql';

@Injectable()
export class PostgresPromotionRepository extends PromotionRepository {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(PromotionOrmEntity) private readonly promotions: Repository<PromotionOrmEntity>,
    private readonly mapper: PersistenceMapper,
  ) {
    super();
  }

  // Misma transacción: nunca queda una promoción sin sus cupos.
  async save(promotion: Promotion): Promise<void> {
    await this.dataSource.transaction(async (em) => {
      await em.insert(PromotionOrmEntity, this.mapper.toPromotionOrm(promotion));
      await em.query(CREATE_PROMOTION_SLOTS, [promotion.id, promotion.totalSlots]);
    });
  }

  async findById(id: string): Promise<Promotion | null> {
    const orm = await this.promotions.findOneBy({ id });
    return orm ? this.mapper.toPromotion(orm) : null;
  }
}
