import { RetryCause } from '../ports/confirmation-provider';

/** Los reintentos se guardan en la base (sobreviven a reinicios), no con el retry de cockatiel. */
export abstract class RetryPolicy {
  abstract delayMs(attempt: number, cause: RetryCause): number;
}
