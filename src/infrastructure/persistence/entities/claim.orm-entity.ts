import { Column, Entity, PrimaryColumn } from 'typeorm';
import { ClaimStatus, FailureReason } from '../../../domain/claim/claim';

// La tabla es también la cola de confirmaciones (PENDING + next_attempt_at + locked_until).
@Entity({ name: 'claims' })
export class ClaimOrmEntity {
  @PrimaryColumn('uuid')
  id: string;

  // bigserial asignado por Postgres: define el FIFO de la espera.
  @Column({ type: 'bigint', insert: false, update: false })
  seq: string;

  @Column('uuid', { name: 'promotion_id' })
  promotionId: string;

  @Column('text', { name: 'user_id' })
  userId: string;

  @Column('text')
  status: ClaimStatus;

  @Column('uuid', { name: 'slot_id', nullable: true })
  slotId: string | null;

  @Column('boolean', { default: false })
  reassigned: boolean;

  @Column('text', { name: 'failure_reason', nullable: true })
  failureReason: FailureReason | null;

  @Column('int', { default: 0 })
  attempts: number;

  @Column('timestamptz', { name: 'next_attempt_at', nullable: true })
  nextAttemptAt: Date | null;

  @Column('timestamptz', { name: 'locked_until', nullable: true })
  lockedUntil: Date | null;

  @Column('text', { name: 'last_error', nullable: true })
  lastError: string | null;

  @Column('timestamptz', { name: 'created_at', default: () => 'now()' })
  createdAt: Date;

  @Column('timestamptz', { name: 'updated_at', default: () => 'now()' })
  updatedAt: Date;
}
