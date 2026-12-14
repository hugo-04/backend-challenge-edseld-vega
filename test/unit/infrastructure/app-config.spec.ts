import { loadConfig } from '../../../src/infrastructure/config/app-config';

describe('loadConfig', () => {
  it('valores por defecto', () => {
    const c = loadConfig({});
    expect(c.quarantineSeconds).toBe(600); // 10 minutos
    expect(c.role).toBe('all');
    expect(c.provider).toEqual({ url: 'http://localhost:9000', timeoutMs: 15000, maxConcurrency: 20 });
    expect(c.circuitBreaker).toEqual({ failureThreshold: 5, halfOpenAfterMs: 30000 });
    expect(c.validateResponses).toBe(false);
  });

  it('lee QUARANTINE_SECONDS y el resto de variables', () => {
    const c = loadConfig({
      QUARANTINE_SECONDS: '30',
      APP_ROLE: 'worker',
      PROVIDER_URL: 'http://provider:9000/',
      CB_HALF_OPEN_AFTER_MS: '1000',
      OPENAPI_VALIDATE_RESPONSES: 'true',
    });
    expect(c.quarantineSeconds).toBe(30);
    expect(c.role).toBe('worker');
    expect(c.provider.url).toBe('http://provider:9000');
    expect(c.circuitBreaker.halfOpenAfterMs).toBe(1000);
    expect(c.validateResponses).toBe(true);
  });

  it('falla al arrancar si una variable es inválida', () => {
    expect(() => loadConfig({ QUARANTINE_SECONDS: 'diez' })).toThrow(/QUARANTINE_SECONDS/);
    expect(() => loadConfig({ PROVIDER_MAX_CONCURRENCY: '0' })).toThrow(/PROVIDER_MAX_CONCURRENCY/);
    expect(() => loadConfig({ APP_ROLE: 'otro' })).toThrow(/APP_ROLE/);
  });
});
