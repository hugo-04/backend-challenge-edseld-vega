import { ClaimSlotUseCase } from '../../../src/application/use-cases/claims/claim-slot.use-case';
import { GetClaimUseCase } from '../../../src/application/use-cases/claims/get-claim.use-case';
import { Claim, ClaimStatus, FailureReason } from '../../../src/domain/claim/claim';
import { ClaimNotFoundError } from '../../../src/domain/claim/claim.errors';
import { Promotion } from '../../../src/domain/promotion/promotion';
import {
  PromotionEndedError,
  PromotionNotFoundError,
  PromotionNotStartedError,
} from '../../../src/domain/promotion/promotion.errors';
import { FixedClock, InMemoryClaimRepository, InMemoryPromotionRepository } from './fakes';

const at = (iso: string) => new Date(iso);

describe('ClaimSlotUseCase', () => {
  let promotions: InMemoryPromotionRepository;
  let claims: InMemoryClaimRepository;
  let clock: FixedClock;
  let useCase: ClaimSlotUseCase;

  beforeEach(async () => {
    promotions = new InMemoryPromotionRepository();
    claims = new InMemoryClaimRepository(1);
    clock = new FixedClock(at('2026-12-24T15:30:00Z'));
    useCase = new ClaimSlotUseCase(promotions, claims, clock);
    await promotions.save(
      Promotion.restore({ id: 'p-1', name: 'x', totalSlots: 1, startsAt: at('2026-12-24T15:00:00Z'), endsAt: at('2026-12-24T17:00:00Z') }),
    );
  });

  it('404 de dominio si la promoción no existe', async () => {
    await expect(useCase.execute({ promotionId: 'nope', userId: 'u-1' })).rejects.toBeInstanceOf(PromotionNotFoundError);
    expect(claims.createCalls).toBe(0);
  });

  it('crea el reclamo: PENDING con cupo, WAITING sin cupo', async () => {
    const first = await useCase.execute({ promotionId: 'p-1', userId: 'u-1' });
    const second = await useCase.execute({ promotionId: 'p-1', userId: 'u-2' });
    expect(first).toMatchObject({ created: true, claim: { status: ClaimStatus.PENDING, userId: 'u-1' } });
    expect(second).toMatchObject({ created: true, claim: { status: ClaimStatus.WAITING, waitlistPosition: 1 } });
  });

  it('idempotente: la segunda vez devuelve el mismo reclamo sin crear otro', async () => {
    const first = await useCase.execute({ promotionId: 'p-1', userId: 'u-1' });
    const again = await useCase.execute({ promotionId: 'p-1', userId: 'u-1' });
    expect(again.created).toBe(false);
    expect(again.claim.id).toBe(first.claim.id);
    expect(claims.createCalls).toBe(1);
  });

  it('idempotente incluso fuera de la vigencia y si quedó FAILED (un fallo es definitivo)', async () => {
    const failed = new Claim('c-9', 'p-1', 'u-9', ClaimStatus.FAILED, false, FailureReason.REJECTED_BY_PROVIDER, null, new Date(), new Date());
    claims.seed(failed);
    clock.current = at('2026-12-25T00:00:00Z');
    const result = await useCase.execute({ promotionId: 'p-1', userId: 'u-9' });
    expect(result).toEqual({ claim: failed, created: false });
    expect(claims.createCalls).toBe(0);
  });

  it('antes del inicio: PromotionNotStartedError', async () => {
    clock.current = at('2026-12-24T14:00:00Z');
    await expect(useCase.execute({ promotionId: 'p-1', userId: 'u-1' })).rejects.toBeInstanceOf(PromotionNotStartedError);
    expect(claims.createCalls).toBe(0);
  });

  it('después del fin: PromotionEndedError', async () => {
    clock.current = at('2026-12-24T17:00:00Z');
    await expect(useCase.execute({ promotionId: 'p-1', userId: 'u-1' })).rejects.toBeInstanceOf(PromotionEndedError);
    expect(claims.createCalls).toBe(0);
  });

  it('si otra petición igual ganó la carrera, devuelve created=false', async () => {
    claims.createAndReserve = async () => {
      claims.seed(new Claim('c-x', 'p-1', 'u-1', ClaimStatus.PENDING, false, null, null, new Date(), new Date()));
      return { claimId: 'c-x', created: false };
    };
    expect(await useCase.execute({ promotionId: 'p-1', userId: 'u-1' })).toMatchObject({ created: false, claim: { id: 'c-x' } });
  });
});

describe('GetClaimUseCase', () => {
  it('devuelve el reclamo o ClaimNotFoundError', async () => {
    const claims = new InMemoryClaimRepository();
    const claim = new Claim('c-1', 'p-1', 'u-1', ClaimStatus.PENDING, false, null, null, new Date(), new Date());
    claims.seed(claim);
    const get = new GetClaimUseCase(claims);
    expect(await get.execute('c-1')).toBe(claim);
    await expect(get.execute('nope')).rejects.toBeInstanceOf(ClaimNotFoundError);
  });
});
