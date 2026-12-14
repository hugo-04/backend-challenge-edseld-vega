import { ConfirmationRequest, ProviderOutcome } from '../../../src/application/ports/confirmation-provider';
import { HttpConfirmationProvider } from '../../../src/infrastructure/provider/http-confirmation-provider';
import { ProviderThrottledError, ProviderUnavailableError } from '../../../src/infrastructure/provider/provider.errors';
import {
  ResilienceOptions,
  ResilientConfirmationProvider,
} from '../../../src/infrastructure/provider/resilient-confirmation-provider';

type Behaviour = (signal?: AbortSignal) => Promise<ProviderOutcome>;

class FakeHttp {
  calls = 0;
  behaviour: Behaviour = async () => ({ kind: 'CONFIRMED' });
  confirm(_req: ConfirmationRequest, signal?: AbortSignal): Promise<ProviderOutcome> {
    this.calls++;
    return this.behaviour(signal);
  }
}

const req = { claimRef: 'c-1', userId: 'u-1', promoId: 'p-1' };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const unavailable: Behaviour = async () => {
  throw new ProviderUnavailableError('http 503');
};
const hang: Behaviour = (signal) =>
  new Promise((_, reject) => signal?.addEventListener('abort', () => reject(new Error('aborted'))));

describe('ResilientConfirmationProvider (cockatiel)', () => {
  let http: FakeHttp;
  const make = (opts: Partial<ResilienceOptions> = {}) =>
    new ResilientConfirmationProvider(http as unknown as HttpConfirmationProvider, {
      maxConcurrency: 3,
      timeoutMs: 1000,
      failureThreshold: 2,
      halfOpenAfterMs: 60,
      ...opts,
    });

  beforeEach(() => (http = new FakeHttp()));

  it('cerrado: deja pasar y la capacidad es la del bulkhead', async () => {
    const p = make();
    expect(p.circuitState()).toBe('CLOSED');
    expect(p.availableCapacity()).toBe(3);
    expect(await p.confirm(req)).toEqual({ kind: 'CONFIRMED' });
  });

  it('el bulkhead descuenta las llamadas en curso', async () => {
    const p = make();
    let release!: () => void;
    http.behaviour = () => new Promise((r) => (release = () => r({ kind: 'CONFIRMED' })));
    const inFlight = p.confirm(req);
    await sleep(5);
    expect(p.availableCapacity()).toBe(2);
    release();
    await inFlight;
    expect(p.availableCapacity()).toBe(3);
  });

  it('si el bulkhead está lleno, la llamada extra es THROTTLED (no CIRCUIT_OPEN) y no abre el breaker', async () => {
    const p = make({ maxConcurrency: 1, failureThreshold: 1 });
    let release!: () => void;
    http.behaviour = () => new Promise((r) => (release = () => r({ kind: 'CONFIRMED' })));
    const inFlight = p.confirm(req);
    await sleep(5);
    expect(await p.confirm(req)).toEqual({ kind: 'RETRY', cause: 'THROTTLED', detail: 'too many requests' });
    release();
    await inFlight;
    expect(p.circuitState()).toBe('CLOSED');
  });

  it('se abre tras N fallas seguidas: capacidad 0 y no llama al proveedor', async () => {
    const p = make();
    http.behaviour = unavailable;
    expect(await p.confirm(req)).toEqual({ kind: 'RETRY', cause: 'TRANSIENT', detail: 'http 503' });
    expect(await p.confirm(req)).toMatchObject({ kind: 'RETRY', cause: 'TRANSIENT' });
    expect(p.circuitState()).toBe('OPEN');
    expect(p.availableCapacity()).toBe(0);

    const before = http.calls;
    expect(await p.confirm(req)).toEqual({ kind: 'RETRY', cause: 'CIRCUIT_OPEN', detail: 'circuit open' });
    expect(http.calls).toBe(before);
  });

  it('pasado halfOpenAfter deja UNA llamada de prueba; si sale bien se cierra', async () => {
    const p = make();
    http.behaviour = unavailable;
    await p.confirm(req);
    await p.confirm(req);
    await sleep(80);
    expect(p.availableCapacity()).toBe(1);

    let release!: () => void;
    http.behaviour = () => new Promise((r) => (release = () => r({ kind: 'CONFIRMED' })));
    const probe = p.confirm(req);
    await sleep(5);
    expect(p.circuitState()).toBe('HALF_OPEN');
    expect(p.availableCapacity()).toBe(0); // la prueba está en curso
    release();
    expect(await probe).toEqual({ kind: 'CONFIRMED' });
    expect(p.circuitState()).toBe('CLOSED');
    expect(p.availableCapacity()).toBe(3);
  });

  it('si la prueba falla, vuelve a abrirse', async () => {
    const p = make();
    http.behaviour = unavailable;
    await p.confirm(req);
    await p.confirm(req);
    await sleep(80);
    await p.confirm(req);
    expect(p.circuitState()).toBe('OPEN');
    expect(p.availableCapacity()).toBe(0);
  });

  it('el timeout cancela la llamada (AbortSignal) y cuenta como falla', async () => {
    const p = make({ timeoutMs: 30, failureThreshold: 1 });
    http.behaviour = hang;
    expect(await p.confirm(req)).toEqual({ kind: 'RETRY', cause: 'TRANSIENT', detail: 'timeout' });
    expect(p.circuitState()).toBe('OPEN');
  });

  it('un rechazo (422) es una respuesta correcta: no abre el breaker', async () => {
    const p = make();
    http.behaviour = async () => ({ kind: 'REJECTED' });
    for (let i = 0; i < 5; i++) expect(await p.confirm(req)).toEqual({ kind: 'REJECTED' });
    expect(p.circuitState()).toBe('CLOSED');
  });

  it('429 se reintenta como THROTTLED y no abre el breaker', async () => {
    const p = make();
    http.behaviour = async () => {
      throw new ProviderThrottledError();
    };
    for (let i = 0; i < 5; i++) {
      expect(await p.confirm(req)).toEqual({ kind: 'RETRY', cause: 'THROTTLED', detail: 'too many requests' });
    }
    expect(p.circuitState()).toBe('CLOSED');
  });

  it('confirm() nunca lanza: un error desconocido es RETRY UNEXPECTED', async () => {
    const p = make();
    http.behaviour = async () => {
      throw new Error('boom');
    };
    expect(await p.confirm(req)).toEqual({ kind: 'RETRY', cause: 'UNEXPECTED', detail: 'boom' });
  });
});
