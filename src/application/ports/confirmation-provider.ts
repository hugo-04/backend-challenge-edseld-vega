export interface ConfirmationRequest {
  claimRef: string;
  userId: string;
  promoId: string;
}

export type RetryCause =
  /** 503, 5xx, timeout o red. */
  | 'TRANSIENT'
  /** 429 */
  | 'THROTTLED'
  | 'CIRCUIT_OPEN'
  /** Fuera de contrato; probablemente error nuestro. */
  | 'UNEXPECTED';

export type ProviderOutcome =
  | { kind: 'CONFIRMED' }
  | { kind: 'REJECTED' }
  | { kind: 'RETRY'; cause: RetryCause; detail: string };

export type ProviderCircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN' | 'ISOLATED';

export abstract class ConfirmationProvider {
  /** Nunca lanza: toda falla es un ProviderOutcome. */
  abstract confirm(request: ConfirmationRequest): Promise<ProviderOutcome>;

  /** Capacidad libre ahora; 0 con el breaker abierto. */
  abstract availableCapacity(): number;

  abstract circuitState(): ProviderCircuitState;
}
