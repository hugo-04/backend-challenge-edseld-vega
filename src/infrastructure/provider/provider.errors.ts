/** Falla transitoria: cuenta para el breaker. */
export class ProviderUnavailableError extends Error {
  constructor(readonly detail: string) {
    super(`Proveedor no disponible: ${detail}`);
    this.name = 'ProviderUnavailableError';
  }
}

/** 429: bajar el ritmo, no abre el breaker. */
export class ProviderThrottledError extends Error {
  constructor() {
    super('El proveedor pidió bajar el ritmo (429)');
    this.name = 'ProviderThrottledError';
  }
}
