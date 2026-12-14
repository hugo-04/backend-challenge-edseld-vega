import { ProviderOutcome } from '../../ports/confirmation-provider';
import { ConfirmationQueue, PendingConfirmation } from '../../ports/confirmation-queue';
import { RetryPolicy } from '../../policies/retry-policy';

type OutcomeKind = ProviderOutcome['kind'];
type OutcomeOf<K extends OutcomeKind> = Extract<ProviderOutcome, { kind: K }>;

/** Strategy: un handler por cada respuesta del proveedor. */
export interface OutcomeHandler<K extends OutcomeKind = OutcomeKind> {
  readonly kind: K;
  handle(item: PendingConfirmation, outcome: OutcomeOf<K>): Promise<void>;
}

export class ConfirmedHandler implements OutcomeHandler<'CONFIRMED'> {
  readonly kind = 'CONFIRMED' as const;
  constructor(private readonly queue: ConfirmationQueue) {}

  async handle(item: PendingConfirmation): Promise<void> {
    await this.queue.markConfirmed(item.claimId);
  }
}

export class RejectedHandler implements OutcomeHandler<'REJECTED'> {
  readonly kind = 'REJECTED' as const;
  constructor(
    private readonly queue: ConfirmationQueue,
    private readonly quarantineSeconds: number,
  ) {}

  async handle(item: PendingConfirmation): Promise<void> {
    await this.queue.markRejected(item.claimId, this.quarantineSeconds);
  }
}

export class RetryHandler implements OutcomeHandler<'RETRY'> {
  readonly kind = 'RETRY' as const;
  constructor(
    private readonly queue: ConfirmationQueue,
    private readonly retryPolicy: RetryPolicy,
  ) {}

  async handle(item: PendingConfirmation, outcome: OutcomeOf<'RETRY'>): Promise<void> {
    const delay = this.retryPolicy.delayMs(item.attempt, outcome.cause);
    await this.queue.scheduleRetry(item.claimId, delay, `${outcome.cause}: ${outcome.detail}`);
  }
}
