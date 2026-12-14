import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { QuarantineReleaseResult, SlotLifecycleRepository } from '../../../application/ports/slot-lifecycle.repository';
import { ClaimStatus, FailureReason } from '../../../domain/claim/claim';
import { SlotStatus } from '../../../domain/promotion/slot-status';
import { ClaimOrmEntity } from '../entities/claim.orm-entity';
import { PromotionOrmEntity } from '../entities/promotion.orm-entity';
import { SlotOrmEntity } from '../entities/slot.orm-entity';
import { TRY_ADVISORY_XACT_LOCK } from '../native-sql';

// Un solo mantenimiento a la vez mueve cupos, aunque haya varias instancias.
const MAINTENANCE_LOCK_KEY = 727001;

interface LockedSlot {
  id: string;
  promotionId: string;
  open?: boolean;
}

@Injectable()
export class PostgresSlotLifecycleRepository extends SlotLifecycleRepository {
  constructor(private readonly dataSource: DataSource) {
    super();
  }

  async expireWaitingClaims(): Promise<number> {
    // UpdateQueryBuilder no tiene subQuery().
    const expiredPromotions = this.dataSource
      .createQueryBuilder()
      .select('p.id')
      .from(PromotionOrmEntity, 'p')
      .where('p.endsAt <= now()')
      .getQuery();
    const res = await this.dataSource
      .createQueryBuilder()
      .update(ClaimOrmEntity)
      .set({ status: ClaimStatus.FAILED, failureReason: FailureReason.PROMOTION_EXPIRED, updatedAt: () => 'now()' })
      .where('status = :waiting', { waiting: ClaimStatus.WAITING })
      .andWhere(`promotion_id IN (${expiredPromotions})`)
      .execute();
    return res.affected ?? 0;
  }

  async releaseOneQuarantinedSlot(): Promise<QuarantineReleaseResult> {
    return this.dataSource.transaction(async (em) => {
      if (!(await this.tryLock(em))) return 'BUSY';
      const slot = await em
        .getRepository(SlotOrmEntity)
        .createQueryBuilder('s')
        .innerJoin(PromotionOrmEntity, 'p', 'p.id = s.promotionId')
        .select('s.id', 'id')
        .addSelect('s.promotionId', 'promotionId')
        .addSelect('p.endsAt > now()', 'open')
        .where('s.status = :quarantine', { quarantine: SlotStatus.QUARANTINE })
        .andWhere('s.quarantineUntil <= now()')
        .orderBy('s.quarantineUntil')
        .limit(1)
        .setLock('pessimistic_write', undefined, ['s'])
        .setOnLocked('skip_locked')
        .getRawOne<LockedSlot>();
      if (!slot) return 'NONE';

      if (slot.open && (await this.assignSlotToFirstWaiting(em, slot.id, slot.promotionId))) {
        return 'REASSIGNED';
      }
      // Promoción vencida: su cupo ya no se reasigna.
      await em.update(
        SlotOrmEntity,
        { id: slot.id },
        { status: SlotStatus.FREE, quarantineUntil: null, updatedAt: () => 'now()' },
      );
      return 'FREED';
    });
  }

  async assignOneFreeSlotToWaiting(): Promise<boolean> {
    return this.dataSource.transaction(async (em) => {
      if (!(await this.tryLock(em))) return false;
      const slot = await em
        .getRepository(SlotOrmEntity)
        .createQueryBuilder('s')
        .innerJoin(PromotionOrmEntity, 'p', 'p.id = s.promotionId')
        .select('s.id', 'id')
        .addSelect('s.promotionId', 'promotionId')
        .where('s.status = :free', { free: SlotStatus.FREE })
        .andWhere('p.endsAt > now()')
        .andWhere(
          (qb) =>
            `EXISTS ${qb
              .subQuery()
              .select('1')
              .from(ClaimOrmEntity, 'w')
              .where('w.promotion_id = s.promotion_id')
              .andWhere('w.status = :waiting')
              .getQuery()}`,
        )
        .setParameter('waiting', ClaimStatus.WAITING)
        .orderBy('s.slotNumber')
        .limit(1)
        .setLock('pessimistic_write', undefined, ['s'])
        .setOnLocked('skip_locked')
        .getRawOne<LockedSlot>();
      if (!slot) return false;
      return this.assignSlotToFirstWaiting(em, slot.id, slot.promotionId);
    });
  }

  private async assignSlotToFirstWaiting(em: EntityManager, slotId: string, promotionId: string): Promise<boolean> {
    const first = await em
      .getRepository(ClaimOrmEntity)
      .createQueryBuilder('c')
      .select(['c.id'])
      .where('c.promotionId = :promotionId', { promotionId })
      .andWhere('c.status = :waiting', { waiting: ClaimStatus.WAITING })
      .orderBy('c.seq')
      .limit(1)
      .setLock('pessimistic_write')
      .getOne();
    if (!first) return false;

    await em.update(
      SlotOrmEntity,
      { id: slotId },
      { status: SlotStatus.HELD, claimId: first.id, quarantineUntil: null, updatedAt: () => 'now()' },
    );
    await em.update(
      ClaimOrmEntity,
      { id: first.id },
      {
        status: ClaimStatus.PENDING,
        slotId,
        reassigned: true,
        nextAttemptAt: () => 'now()',
        updatedAt: () => 'now()',
      },
    );
    return true;
  }

  private async tryLock(em: EntityManager): Promise<boolean> {
    const [row] = await em.query(TRY_ADVISORY_XACT_LOCK, [MAINTENANCE_LOCK_KEY]);
    return row.ok;
  }
}
