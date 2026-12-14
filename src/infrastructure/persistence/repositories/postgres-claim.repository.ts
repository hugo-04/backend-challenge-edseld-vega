import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { DataSource, LessThanOrEqual, Repository } from 'typeorm';
import { ClaimRepository, ReservationResult } from '../../../application/ports/claim.repository';
import { Claim, ClaimStatus } from '../../../domain/claim/claim';
import { ClaimOrmEntity } from '../entities/claim.orm-entity';
import { PersistenceMapper } from '../mapping/persistence.mapper';
import { RESERVE_FREE_SLOT } from '../native-sql';
import { firstRow } from '../sql-result';

@Injectable()
export class PostgresClaimRepository extends ClaimRepository {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(ClaimOrmEntity) private readonly claims: Repository<ClaimOrmEntity>,
    private readonly mapper: PersistenceMapper,
  ) {
    super();
  }

  async findById(id: string): Promise<Claim | null> {
    const orm = await this.claims.findOneBy({ id });
    return orm ? this.toDomain(orm) : null;
  }

  async findByUser(promotionId: string, userId: string): Promise<Claim | null> {
    const orm = await this.claims.findOneBy({ promotionId, userId });
    return orm ? this.toDomain(orm) : null;
  }

  // Transacción corta que nunca llama al proveedor: así no retiene conexiones bajo carga.
  async createAndReserve(promotionId: string, userId: string): Promise<ReservationResult> {
    return this.dataSource.transaction(async (em) => {
      const id = randomUUID();
      const inserted = await em
        .createQueryBuilder()
        .insert()
        .into(ClaimOrmEntity)
        .values({ id, promotionId, userId, status: ClaimStatus.WAITING })
        .orIgnore() // idempotencia: UNIQUE (promotion_id, user_id)
        .returning('id')
        .updateEntity(false)
        .execute();

      if ((inserted.raw as unknown[]).length === 0) {
        const existing = await em.findOne(ClaimOrmEntity, { where: { promotionId, userId }, select: { id: true } });
        return { claimId: existing!.id, created: false };
      }

      const slotId = firstRow<{ id: string }>(await em.query(RESERVE_FREE_SLOT, [promotionId, id]))?.id;
      if (slotId) {
        await em.update(
          ClaimOrmEntity,
          { id },
          { status: ClaimStatus.PENDING, slotId, nextAttemptAt: () => 'now()', updatedAt: () => 'now()' },
        );
      }
      return { claimId: id, created: true };
    });
  }

  private async toDomain(orm: ClaimOrmEntity): Promise<Claim> {
    const waitlistPosition =
      orm.status === ClaimStatus.WAITING
        ? await this.claims.count({
            where: { promotionId: orm.promotionId, status: ClaimStatus.WAITING, seq: LessThanOrEqual(orm.seq) },
          })
        : null;
    return this.mapper.toClaim(orm, waitlistPosition);
  }
}
