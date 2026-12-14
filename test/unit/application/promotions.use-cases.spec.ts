import { CreatePromotionUseCase } from '../../../src/application/use-cases/promotions/create-promotion.use-case';
import { GetPromotionReportUseCase } from '../../../src/application/use-cases/promotions/get-promotion-report.use-case';
import { GetPromotionUseCase } from '../../../src/application/use-cases/promotions/get-promotion.use-case';
import { Promotion } from '../../../src/domain/promotion/promotion';
import { PromotionCounts } from '../../../src/domain/promotion/promotion-report';
import {
  InvalidPromotionWindowError,
  PromotionNotFoundError,
} from '../../../src/domain/promotion/promotion.errors';
import { FixedClock, InMemoryPromotionRepository, StubReportReader } from './fakes';

const at = (iso: string) => new Date(iso);

describe('Casos de uso de promociones', () => {
  let repo: InMemoryPromotionRepository;
  let clock: FixedClock;

  beforeEach(() => {
    repo = new InMemoryPromotionRepository();
    clock = new FixedClock(at('2026-12-24T15:00:00Z'));
  });

  describe('CreatePromotionUseCase', () => {
    it('guarda la promoción usando la hora del Clock y la devuelve activa', async () => {
      const view = await new CreatePromotionUseCase(repo, clock).execute({
        name: 'Navidad',
        totalSlots: 3,
        startsAt: null,
        endsAt: at('2026-12-24T17:00:00Z'),
      });
      expect(view.active).toBe(true);
      expect(view.promotion.startsAt).toEqual(clock.current);
      expect(repo.items.get(view.promotion.id)).toBe(view.promotion);
    });

    it('una promoción programada a futuro no está activa', async () => {
      const view = await new CreatePromotionUseCase(repo, clock).execute({
        name: 'Futura',
        totalSlots: 1,
        startsAt: at('2026-12-31T00:00:00Z'),
        endsAt: at('2027-01-01T00:00:00Z'),
      });
      expect(view.active).toBe(false);
    });

    it('no guarda nada si la ventana es inválida', async () => {
      await expect(
        new CreatePromotionUseCase(repo, clock).execute({ name: 'x', totalSlots: 1, startsAt: null, endsAt: at('2026-12-24T14:00:00Z') }),
      ).rejects.toBeInstanceOf(InvalidPromotionWindowError);
      expect(repo.items.size).toBe(0);
    });
  });

  describe('GetPromotionUseCase', () => {
    it('404 de dominio si no existe', async () => {
      await expect(new GetPromotionUseCase(repo, clock).execute('nope')).rejects.toBeInstanceOf(PromotionNotFoundError);
    });

    it('calcula active con la hora actual', async () => {
      const p = Promotion.restore({ id: 'p-1', name: 'x', totalSlots: 1, startsAt: at('2026-12-24T14:00:00Z'), endsAt: at('2026-12-24T16:00:00Z') });
      await repo.save(p);
      const get = new GetPromotionUseCase(repo, clock);
      expect((await get.execute('p-1')).active).toBe(true);
      clock.current = at('2026-12-24T16:00:00Z');
      expect((await get.execute('p-1')).active).toBe(false);
    });
  });

  describe('GetPromotionReportUseCase', () => {
    const counts: PromotionCounts = {
      claims: { confirmed: 1, pending: 2, pendingReassigned: 1, waiting: 3, failed: 1, failedRejectedByProvider: 1, failedPromotionExpired: 0 },
      slots: { total: 4, free: 0, held: 2, confirmed: 1, quarantine: 1 },
    };

    it('combina la promoción con los conteos', async () => {
      await repo.save(Promotion.restore({ id: 'p-1', name: 'x', totalSlots: 4, startsAt: at('2026-12-24T14:00:00Z'), endsAt: at('2026-12-25T00:00:00Z') }));
      const reader = new StubReportReader(counts);
      const report = await new GetPromotionReportUseCase(new GetPromotionUseCase(repo, clock), reader).execute('p-1');
      expect(report.promotion.promotion.id).toBe('p-1');
      expect(report.promotion.active).toBe(true);
      expect(report.claims).toEqual(counts.claims);
      expect(report.slots).toEqual(counts.slots);
    });

    it('404 sin consultar los conteos', async () => {
      const reader = new StubReportReader(counts);
      await expect(new GetPromotionReportUseCase(new GetPromotionUseCase(repo, clock), reader).execute('nope')).rejects.toBeInstanceOf(
        PromotionNotFoundError,
      );
      expect(reader.asked).toEqual([]);
    });
  });
});
