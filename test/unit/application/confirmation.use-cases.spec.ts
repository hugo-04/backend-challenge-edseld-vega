import { PendingConfirmation } from '../../../src/application/ports/confirmation-queue';
import { ConfirmClaimUseCase } from '../../../src/application/use-cases/confirmation/confirm-claim.use-case';
import { LeasePendingConfirmationsUseCase } from '../../../src/application/use-cases/confirmation/lease-pending-confirmations.use-case';
import { ConfirmedHandler, RejectedHandler, RetryHandler } from '../../../src/application/use-cases/confirmation/outcome-handlers';
import { RecordingQueue, RecordingRetryPolicy, ScriptedProvider } from './fakes';

const item: PendingConfirmation = { claimId: 'c-1', promotionId: 'p-1', userId: 'u-1', attempt: 3 };

describe('ConfirmClaimUseCase', () => {
  let queue: RecordingQueue;
  let provider: ScriptedProvider;
  let retry: RecordingRetryPolicy;
  let useCase: ConfirmClaimUseCase;

  beforeEach(() => {
    queue = new RecordingQueue();
    provider = new ScriptedProvider();
    retry = new RecordingRetryPolicy(1234);
    useCase = new ConfirmClaimUseCase(provider, [
      new ConfirmedHandler(queue),
      new RejectedHandler(queue, 600),
      new RetryHandler(queue, retry),
    ]);
  });

  it('envía al proveedor el id del reclamo como claim_ref', async () => {
    await useCase.execute(item);
    expect(provider.requests).toEqual([{ claimRef: 'c-1', userId: 'u-1', promoId: 'p-1' }]);
  });

  it('CONFIRMED marca confirmado', async () => {
    provider.outcome = { kind: 'CONFIRMED' };
    expect(await useCase.execute(item)).toEqual({ kind: 'CONFIRMED' });
    expect(queue.calls).toEqual([{ op: 'markConfirmed', args: ['c-1'] }]);
  });

  it('REJECTED marca rechazado con la cuarentena configurada', async () => {
    provider.outcome = { kind: 'REJECTED' };
    await useCase.execute(item);
    expect(queue.calls).toEqual([{ op: 'markRejected', args: ['c-1', 600] }]);
  });

  it('RETRY reprograma con la demora de la RetryPolicy (por intento y causa)', async () => {
    provider.outcome = { kind: 'RETRY', cause: 'THROTTLED', detail: 'http 429' };
    await useCase.execute(item);
    expect(retry.asked).toEqual([{ attempt: 3, cause: 'THROTTLED' }]);
    expect(queue.calls).toEqual([{ op: 'scheduleRetry', args: ['c-1', 1234, 'THROTTLED: http 429'] }]);
  });

  it('falla si falta el handler de un resultado', async () => {
    const partial = new ConfirmClaimUseCase(provider, [new ConfirmedHandler(queue)]);
    provider.outcome = { kind: 'REJECTED' };
    await expect(partial.execute(item)).rejects.toThrow(/REJECTED/);
  });
});

describe('LeasePendingConfirmationsUseCase', () => {
  it('con capacidad 0 (breaker abierto o bulkhead lleno) no toca la cola', async () => {
    const queue = new RecordingQueue();
    const provider = new ScriptedProvider();
    provider.capacity = 0;
    expect(await new LeasePendingConfirmationsUseCase(queue, provider, 20000).execute()).toEqual([]);
    expect(queue.calls).toEqual([]);
  });

  it('pide a la cola tantos como la capacidad, con el arriendo configurado', async () => {
    const queue = new RecordingQueue();
    queue.toLease = [item, { ...item, claimId: 'c-2' }];
    const provider = new ScriptedProvider();
    provider.capacity = 7;
    const leased = await new LeasePendingConfirmationsUseCase(queue, provider, 20000).execute();
    expect(queue.calls).toEqual([{ op: 'lease', args: [7, 20000] }]);
    expect(leased).toHaveLength(2);
  });
});
