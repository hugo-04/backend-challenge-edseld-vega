import { Column, Entity, PrimaryColumn } from 'typeorm';
import { SlotStatus } from '../../../domain/promotion/slot-status';

// Una fila por cupo: no existe la fila N+1, así que no se puede sobreasignar.
@Entity({ name: 'slots' })
export class SlotOrmEntity {
  @PrimaryColumn('uuid', { default: () => 'gen_random_uuid()' })
  id: string;

  @Column('uuid', { name: 'promotion_id' })
  promotionId: string;

  @Column('int', { name: 'slot_number' })
  slotNumber: number;

  @Column('text')
  status: SlotStatus;

  @Column('uuid', { name: 'claim_id', nullable: true })
  claimId: string | null;

  @Column('timestamptz', { name: 'quarantine_until', nullable: true })
  quarantineUntil: Date | null;

  @Column('timestamptz', { name: 'updated_at', default: () => 'now()' })
  updatedAt: Date;
}
