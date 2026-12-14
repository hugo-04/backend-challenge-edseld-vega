import { Claim, ClaimStatus, FailureReason } from '../../../../src/domain/claim/claim';
import { Promotion } from '../../../../src/domain/promotion/promotion';
import { ClaimOrmEntity } from '../../../../src/infrastructure/persistence/entities/claim.orm-entity';
import { PromotionOrmEntity } from '../../../../src/infrastructure/persistence/entities/promotion.orm-entity';
import { PersistenceMapper } from '../../../../src/infrastructure/persistence/mapping/persistence.mapper';

describe('PersistenceMapper (perfiles de automapper)', () => {
  const mapper = new PersistenceMapper();
  const startsAt = new Date('2026-12-24T15:00:00.000Z');
  const endsAt = new Date('2026-12-24T17:00:00.000Z');

  function promotionOrm(): PromotionOrmEntity {
    return Object.assign(new PromotionOrmEntity(), {
      id: '6b1f9a3e-6c2d-4a8e-9f0a-2a1b3c4d5e6f',
      name: 'Navidad',
      totalSlots: 500,
      startsAt,
      endsAt,
      createdAt: new Date('2026-12-01T00:00:00.000Z'),
    });
  }

  function claimOrm(overrides: Partial<ClaimOrmEntity> = {}): ClaimOrmEntity {
    return Object.assign(new ClaimOrmEntity(), {
      id: '0f8c2a6e-3b7d-4f1e-a2c9-7d5e6f8a9b0c',
      seq: '42',
      promotionId: '6b1f9a3e-6c2d-4a8e-9f0a-2a1b3c4d5e6f',
      userId: 'u-1029',
      status: ClaimStatus.PENDING,
      slotId: '11111111-1111-4111-8111-111111111111',
      reassigned: false,
      failureReason: null,
      attempts: 2,
      nextAttemptAt: new Date(),
      lockedUntil: null,
      lastError: 'TRANSIENT: http 503',
      createdAt: new Date('2026-12-24T15:00:01.123Z'),
      updatedAt: new Date('2026-12-24T15:00:02.456Z'),
      ...overrides,
    });
  }

  it('ORM → Promotion: reconstruye la entidad de dominio con su ventana', () => {
    const promotion = mapper.toPromotion(promotionOrm());
    expect(promotion).toBeInstanceOf(Promotion);
    expect(promotion.toSnapshot()).toEqual({
      id: '6b1f9a3e-6c2d-4a8e-9f0a-2a1b3c4d5e6f',
      name: 'Navidad',
      totalSlots: 500,
      startsAt,
      endsAt,
    });
    expect(promotion.startsAt.getTime()).toBe(startsAt.getTime());
    expect(promotion.isActiveAt(new Date('2026-12-24T16:00:00Z'))).toBe(true);
  });

  it('Promotion → ORM: solo columnas de la tabla, sin created_at (lo pone Postgres)', () => {
    const promotion = Promotion.create({ name: 'Nueva', totalSlots: 3, startsAt: null, endsAt }, startsAt);
    const orm = mapper.toPromotionOrm(promotion);
    expect(orm).toEqual({ id: promotion.id, name: 'Nueva', totalSlots: 3, startsAt, endsAt });
    expect(orm).not.toHaveProperty('createdAt');
  });

  it('ORM → Claim: conserva null en failureReason y no filtra detalles de la cola', () => {
    const claim = mapper.toClaim(claimOrm(), null);
    expect(claim).toBeInstanceOf(Claim);
    expect(claim.toSnapshot()).toEqual({
      id: '0f8c2a6e-3b7d-4f1e-a2c9-7d5e6f8a9b0c',
      promotionId: '6b1f9a3e-6c2d-4a8e-9f0a-2a1b3c4d5e6f',
      userId: 'u-1029',
      status: ClaimStatus.PENDING,
      reassigned: false,
      failureReason: null,
      waitlistPosition: null,
      createdAt: new Date('2026-12-24T15:00:01.123Z'),
      updatedAt: new Date('2026-12-24T15:00:02.456Z'),
    });
    expect(claim).not.toHaveProperty('attempts');
    expect(claim).not.toHaveProperty('lastError');
  });

  it('ORM → Claim: la posición en la espera llega como argumento del mapeo', () => {
    const claim = mapper.toClaim(claimOrm({ status: ClaimStatus.WAITING, slotId: null }), 7);
    expect(claim.status).toBe(ClaimStatus.WAITING);
    expect(claim.waitlistPosition).toBe(7);
  });

  it('ORM → Claim: FAILED con su motivo y reasignado', () => {
    const claim = mapper.toClaim(
      claimOrm({ status: ClaimStatus.FAILED, failureReason: FailureReason.REJECTED_BY_PROVIDER, reassigned: true }),
      null,
    );
    expect(claim).toMatchObject({
      status: ClaimStatus.FAILED,
      failureReason: FailureReason.REJECTED_BY_PROVIDER,
      reassigned: true,
      waitlistPosition: null,
    });
    expect(claim.isFinal()).toBe(true);
  });
});
