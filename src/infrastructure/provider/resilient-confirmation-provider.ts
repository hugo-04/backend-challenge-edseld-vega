import {
  BulkheadPolicy,
  CircuitBreakerPolicy,
  CircuitState,
  ConsecutiveBreaker,
  IPolicy,
  TaskCancelledError,
  TimeoutStrategy,
  bulkhead,
  circuitBreaker,
  handleWhen,
  BrokenCircuitError,
  BulkheadRejectedError,
  IsolatedCircuitError,
  timeout,
  wrap,
} from 'cockatiel';
import {
  ConfirmationProvider,
  ConfirmationRequest,
  ProviderCircuitState,
  ProviderOutcome,
} from '../../application/ports/confirmation-provider';
import { HttpConfirmationProvider } from './http-confirmation-provider';
import { ProviderThrottledError, ProviderUnavailableError } from './provider.errors';

export interface ResilienceOptions {
  maxConcurrency: number;
  timeoutMs: number;
  failureThreshold: number;
  halfOpenAfterMs: number;
}

const STATE_NAMES: Record<CircuitState, ProviderCircuitState> = {
  [CircuitState.Closed]: 'CLOSED',
  [CircuitState.Open]: 'OPEN',
  [CircuitState.HalfOpen]: 'HALF_OPEN',
  [CircuitState.Isolated]: 'ISOLATED',
};

/** Decorator: bulkhead → breaker → timeout. Solo 5xx/red/timeout abren el breaker (no 422, 409 ni 429). */
export class ResilientConfirmationProvider extends ConfirmationProvider {
  private readonly bulkhead: BulkheadPolicy;
  private readonly breaker: CircuitBreakerPolicy;
  private readonly policy: IPolicy;
  private openedAt = 0;

  constructor(
    private readonly http: HttpConfirmationProvider,
    private readonly options: ResilienceOptions,
    private readonly now: () => number = Date.now,
  ) {
    super();
    this.bulkhead = bulkhead(options.maxConcurrency, 0);
    this.breaker = circuitBreaker(
      handleWhen((err) => err instanceof ProviderUnavailableError || err instanceof TaskCancelledError),
      { halfOpenAfter: options.halfOpenAfterMs, breaker: new ConsecutiveBreaker(options.failureThreshold) },
    );
    this.breaker.onStateChange((state) => {
      if (state === CircuitState.Open) this.openedAt = this.now();
    });
    this.policy = wrap(this.bulkhead, this.breaker, timeout(options.timeoutMs, TimeoutStrategy.Aggressive));
  }

  async confirm(request: ConfirmationRequest): Promise<ProviderOutcome> {
    try {
      return await this.policy.execute(async ({ signal }) => {
        try {
          return await this.http.confirm(request, signal);
        } catch (err) {
          // El fetch abortado puede rechazar antes que la política: es un timeout.
          if (signal.aborted) throw new TaskCancelledError();
          throw err;
        }
      });
    } catch (err) {
      return this.toOutcome(err);
    }
  }

  availableCapacity(): number {
    const slots = this.bulkhead.executionSlots;
    switch (this.breaker.state) {
      case CircuitState.Closed:
        return slots;
      case CircuitState.Open:
        // Pasado halfOpenAfter, la siguiente llamada es la de prueba.
        return this.now() - this.openedAt >= this.options.halfOpenAfterMs ? Math.min(1, slots) : 0;
      default:
        return 0;
    }
  }

  circuitState(): ProviderCircuitState {
    return STATE_NAMES[this.breaker.state];
  }

  /** instanceof: en cockatiel 3.2.1 los helpers isXxxError comprueban la marca equivocada. */
  private toOutcome(err: unknown): ProviderOutcome {
    if (err instanceof BrokenCircuitError || err instanceof IsolatedCircuitError) {
      return { kind: 'RETRY', cause: 'CIRCUIT_OPEN', detail: 'circuit open' };
    }
    if (err instanceof TaskCancelledError) {
      return { kind: 'RETRY', cause: 'TRANSIENT', detail: 'timeout' };
    }
    if (err instanceof ProviderUnavailableError) {
      return { kind: 'RETRY', cause: 'TRANSIENT', detail: err.detail };
    }
    if (err instanceof ProviderThrottledError || err instanceof BulkheadRejectedError) {
      return { kind: 'RETRY', cause: 'THROTTLED', detail: 'too many requests' };
    }
    return { kind: 'RETRY', cause: 'UNEXPECTED', detail: (err as Error)?.message ?? String(err) };
  }
}
