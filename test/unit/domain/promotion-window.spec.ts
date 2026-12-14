import { PromotionWindow } from '../../../src/domain/promotion/promotion-window';
import { InvalidPromotionWindowError } from '../../../src/domain/promotion/promotion.errors';

const at = (iso: string) => new Date(iso);
const now = at('2026-12-24T15:00:00Z');

describe('PromotionWindow', () => {
  it('sin inicio empieza en now', () => {
    const w = PromotionWindow.create(null, at('2026-12-24T16:00:00Z'), now);
    expect(w.startsAt).toEqual(now);
  });

  it('no se puede construir con fin <= inicio', () => {
    expect(() => PromotionWindow.create(at('2026-12-24T16:00:00Z'), at('2026-12-24T16:00:00Z'), now)).toThrow(
      InvalidPromotionWindowError,
    );
  });

  it('es [inicio, fin): incluye el inicio y excluye el fin', () => {
    const w = PromotionWindow.restore(at('2026-12-24T15:00:00Z'), at('2026-12-24T16:00:00Z'));
    expect(w.containsInstant(at('2026-12-24T15:00:00Z'))).toBe(true);
    expect(w.containsInstant(at('2026-12-24T16:00:00Z'))).toBe(false);
    expect(w.hasStartedAt(at('2026-12-24T14:59:59.999Z'))).toBe(false);
    expect(w.hasEndedAt(at('2026-12-24T16:00:00Z'))).toBe(true);
  });

  it('restore no valida contra la hora actual (una promoción vencida se puede leer)', () => {
    expect(() => PromotionWindow.restore(at('2020-01-01T00:00:00Z'), at('2020-01-02T00:00:00Z'))).not.toThrow();
  });
});
