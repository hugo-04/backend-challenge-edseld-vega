import { MAX_SLOTS_PER_PROMOTION, Promotion } from '../../../src/domain/promotion/promotion';
import {
  InvalidPromotionWindowError,
  InvalidTotalSlotsError,
  PromotionEndedError,
  PromotionNotStartedError,
} from '../../../src/domain/promotion/promotion.errors';

const now = new Date('2026-12-24T15:00:00Z');
const at = (iso: string) => new Date(iso);

describe('Promotion', () => {
  describe('create', () => {
    it('crea una promoción con id, N cupos y ventana', () => {
      const p = Promotion.create({ name: 'Navidad', totalSlots: 500, startsAt: null, endsAt: at('2026-12-24T17:00:00Z') }, now);
      expect(p.id).toMatch(/^[0-9a-f-]{36}$/);
      expect(p.totalSlots).toBe(500);
      expect(p.startsAt).toEqual(now); // sin startsAt empieza ya
      expect(p.endsAt).toEqual(at('2026-12-24T17:00:00Z'));
    });

    it('respeta un inicio programado', () => {
      const p = Promotion.create(
        { name: 'Año nuevo', totalSlots: 1, startsAt: at('2026-12-31T23:00:00Z'), endsAt: at('2027-01-01T02:00:00Z') },
        now,
      );
      expect(p.startsAt).toEqual(at('2026-12-31T23:00:00Z'));
      expect(p.isActiveAt(now)).toBe(false);
    });

    it.each([0, -1, 1.5, MAX_SLOTS_PER_PROMOTION + 1])('rechaza totalSlots = %p', (totalSlots) => {
      expect(() => Promotion.create({ name: 'x', totalSlots, startsAt: null, endsAt: at('2026-12-25T00:00:00Z') }, now)).toThrow(
        InvalidTotalSlotsError,
      );
    });

    it('acepta el máximo de cupos', () => {
      expect(
        Promotion.create({ name: 'x', totalSlots: MAX_SLOTS_PER_PROMOTION, startsAt: null, endsAt: at('2026-12-25T00:00:00Z') }, now)
          .totalSlots,
      ).toBe(MAX_SLOTS_PER_PROMOTION);
    });

    it('rechaza una ventana que termina antes de empezar', () => {
      expect(() =>
        Promotion.create({ name: 'x', totalSlots: 1, startsAt: at('2026-12-25T00:00:00Z'), endsAt: at('2026-12-24T00:00:00Z') }, now),
      ).toThrow(InvalidPromotionWindowError);
    });

    it('sin startsAt, rechaza un fin en el pasado o igual a ahora', () => {
      expect(() => Promotion.create({ name: 'x', totalSlots: 1, startsAt: null, endsAt: now }, now)).toThrow(
        InvalidPromotionWindowError,
      );
      expect(() =>
        Promotion.create({ name: 'x', totalSlots: 1, startsAt: null, endsAt: at('2026-12-24T14:00:00Z') }, now),
      ).toThrow(InvalidPromotionWindowError);
    });
  });

  describe('ensureAcceptsClaimsAt', () => {
    const promo = Promotion.restore({
      id: 'p-1',
      name: 'x',
      totalSlots: 1,
      startsAt: at('2026-12-24T15:00:00Z'),
      endsAt: at('2026-12-24T17:00:00Z'),
    });

    it('acepta dentro de la vigencia (inicio incluido)', () => {
      expect(() => promo.ensureAcceptsClaimsAt(at('2026-12-24T15:00:00Z'))).not.toThrow();
      expect(() => promo.ensureAcceptsClaimsAt(at('2026-12-24T16:59:59Z'))).not.toThrow();
    });

    it('antes del inicio: PROMOTION_NOT_STARTED', () => {
      expect(() => promo.ensureAcceptsClaimsAt(at('2026-12-24T14:59:59Z'))).toThrow(PromotionNotStartedError);
    });

    it('desde el fin (excluido): PROMOTION_ENDED', () => {
      expect(() => promo.ensureAcceptsClaimsAt(at('2026-12-24T17:00:00Z'))).toThrow(PromotionEndedError);
      expect(new PromotionEndedError('p-1').code).toBe('PROMOTION_ENDED');
      expect(new PromotionNotStartedError('p-1').code).toBe('PROMOTION_NOT_STARTED');
    });

    it('isActiveAt coincide con la regla', () => {
      expect(promo.isActiveAt(at('2026-12-24T16:00:00Z'))).toBe(true);
      expect(promo.isActiveAt(at('2026-12-24T17:00:00Z'))).toBe(false);
      expect(promo.isActiveAt(at('2026-12-24T14:00:00Z'))).toBe(false);
    });
  });

  it('restore + toSnapshot ida y vuelta', () => {
    const snapshot = { id: 'p-1', name: 'x', totalSlots: 3, startsAt: now, endsAt: at('2026-12-25T00:00:00Z') };
    expect(Promotion.restore(snapshot).toSnapshot()).toEqual(snapshot);
  });
});
