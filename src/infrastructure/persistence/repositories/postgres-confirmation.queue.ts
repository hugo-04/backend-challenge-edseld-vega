import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ConfirmationQueue, PendingConfirmation } from '../../../application/ports/confirmation-queue';
import { ClaimStatus, FailureReason } from '../../../domain/claim/claim';
import { SlotStatus } from '../../../domain/promotion/slot-status';
import { ClaimOrmEntity } from '../entities/claim.orm-entity';
import { SlotOrmEntity } from '../entities/slot.orm-entity';
import { LEASE_PENDING_CLAIMS } from '../native-sql';
import { rows } from '../sql-result';

interface LeasedRow {
  id: string;
  promotion_id: string;
  user_id: string;
  attempts: number;
}

// Las transiciones filtran por status = PENDING para ser idempotentes.
@Injectable()
export class PostgresConfirmationQueue extends ConfirmationQueue {
  constructor(private readonly dataSource: DataSource) {
    super();
  }

  async lease(limit: number, leaseMs: number): Promise<PendingConfirmation[]> {
    if (limit <= 0) return [];
    const res = await this.dataSource.query(LEASE_PENDING_CLAIMS, [limit, leaseMs]);
    return rows<LeasedRow>(res).map((r) => ({
      claimId: r.id,
      promotionId: r.promotion_id,
      userId: r.user_id,
      attempt: r.attempts,
    }));
  }

  async markConfirmed(claimId: string): Promise<boolean> {
    return this.dataSource.transaction(async (em) => {
      const res = await em
        .createQueryBuilder()
        .update(ClaimOrmEntity)
        .set({
          status: ClaimStatus.CONFIRMED,
          lockedUntil: null,
          nextAttemptAt: null,
          lastError: null,
          updatedAt: () => 'now()',
        })
        .where({ id: claimId, status: ClaimStatus.PENDING })
        .returning('slot_id')
        .updateEntity(false)
        .execute();
      const slotId = rows<{ slot_id: string }>(res.raw)[0]?.slot_id;
      if (!slotId) return false;
      await em.update(SlotOrmEntity, { id: slotId, claimId }, { status: SlotStatus.CONFIRMED, updatedAt: () => 'now()' });
      return true;
    });
  }

  async markRejected(claimId: string, quarantineSeconds: number): Promise<boolean> {
    return this.dataSource.transaction(async (em) => {
      const claim = await em
        .getRepository(ClaimOrmEntity)
        .createQueryBuilder('c')
        .select(['c.id', 'c.slotId'])
        .where('c.id = :claimId', { claimId })
        .andWhere('c.status = :pending', { pending: ClaimStatus.PENDING })
        .setLock('pessimistic_write')
        .getOne();
      if (!claim) return false;

      await em
        .createQueryBuilder()
        .update(SlotOrmEntity)
        .set({
          status: SlotStatus.QUARANTINE,
          claimId: null,
          quarantineUntil: () => 'now() + make_interval(secs => CAST(:quarantineSeconds AS double precision))',
          updatedAt: () => 'now()',
        })
        .where({ id: claim.slotId })
        .setParameter('quarantineSeconds', quarantineSeconds)
        .execute();

      await em.update(
        ClaimOrmEntity,
        { id: claimId },
        {
          status: ClaimStatus.FAILED,
          failureReason: FailureReason.REJECTED_BY_PROVIDER,
          slotId: null,
          lockedUntil: null,
          nextAttemptAt: null,
          lastError: null,
          updatedAt: () => 'now()',
        },
      );
      return true;
    });
  }

  async scheduleRetry(claimId: string, delayMs: number, reason: string): Promise<void> {
    await this.dataSource
      .createQueryBuilder()
      .update(ClaimOrmEntity)
      .set({
        lockedUntil: null,
        nextAttemptAt: () => 'now() + make_interval(secs => CAST(:delayMs AS double precision) / 1000)',
        lastError: reason.slice(0, 500),
        updatedAt: () => 'now()',
      })
      .where({ id: claimId, status: ClaimStatus.PENDING })
      .setParameter('delayMs', delayMs)
      .execute();
  }
}
