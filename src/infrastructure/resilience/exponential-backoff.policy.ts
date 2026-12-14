import { GeneratorFn, halfJitterGenerator } from 'cockatiel';
import { RetryCause } from '../../application/ports/confirmation-provider';
import { RetryPolicy } from '../../application/policies/retry-policy';

export interface BackoffOptions {
  baseMs: number;
  maxMs: number;
}

/** El jitter evita que los reintentos lleguen juntos al proveedor. */
export class ExponentialBackoffPolicy extends RetryPolicy {
  constructor(
    private readonly options: BackoffOptions,
    private readonly generator: GeneratorFn<number> = halfJitterGenerator,
  ) {
    super();
  }

  delayMs(attempt: number, _cause: RetryCause): number {
    const [delay] = this.generator(Math.max(0, attempt - 1), {
      generator: this.generator,
      initialDelay: this.options.baseMs,
      maxDelay: this.options.maxMs,
      exponent: 2,
    });
    return delay;
  }
}
