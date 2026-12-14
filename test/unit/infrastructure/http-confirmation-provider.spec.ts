import { createServer, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { HttpConfirmationProvider } from '../../../src/infrastructure/provider/http-confirmation-provider';
import { ProviderThrottledError, ProviderUnavailableError } from '../../../src/infrastructure/provider/provider.errors';

describe('HttpConfirmationProvider', () => {
  let server: Server;
  let provider: HttpConfirmationProvider;
  let next: { status: number; body?: unknown; delayMs?: number };
  let lastBody: unknown;

  beforeAll(async () => {
    server = createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        lastBody = JSON.parse(raw);
        setTimeout(() => {
          res.writeHead(next.status, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(next.body ?? {}));
        }, next.delayMs ?? 0);
      });
    });
    await new Promise<void>((r) => server.listen(0, r));
    provider = new HttpConfirmationProvider(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  });

  afterAll(() => {
    server.closeAllConnections();
    server.close();
  });

  const req = { claimRef: 'c-1', userId: 'u-1', promoId: 'p-1' };

  it('envía claim_ref, user_id y promo_id según el contrato del proveedor', async () => {
    next = { status: 200, body: { claim_ref: 'c-1', status: 'CONFIRMED' } };
    await provider.confirm(req);
    expect(lastBody).toEqual({ claim_ref: 'c-1', user_id: 'u-1', promo_id: 'p-1' });
  });

  it.each([
    [200, { claim_ref: 'c-1', status: 'CONFIRMED' }, { kind: 'CONFIRMED' }],
    // 200 REJECTED: observado en el proveedor real.
    [200, { claim_ref: 'c-1', status: 'REJECTED' }, { kind: 'REJECTED' }],
    [422, { claim_ref: 'c-1', status: 'REJECTED' }, { kind: 'REJECTED' }],
    [409, { claim_ref: 'c-1', status: 'CONFIRMED' }, { kind: 'CONFIRMED' }],
    [409, { claim_ref: 'c-1', status: 'REJECTED' }, { kind: 'REJECTED' }],
  ])('HTTP %i %j -> %j', async (status, body, expected) => {
    next = { status, body };
    expect(await provider.confirm(req)).toEqual(expected);
  });

  it('429 (no documentado) lanza ProviderThrottledError', async () => {
    next = { status: 429, body: { error: 'too many requests' } };
    await expect(provider.confirm(req)).rejects.toBeInstanceOf(ProviderThrottledError);
  });

  it.each([503, 500, 502])('%i lanza ProviderUnavailableError', async (status) => {
    next = { status, body: { error: 'service unavailable' } };
    await expect(provider.confirm(req)).rejects.toBeInstanceOf(ProviderUnavailableError);
  });

  it('400 es un error nuestro: RETRY UNEXPECTED, sin lanzar', async () => {
    next = { status: 400, body: { error: 'claim_ref, user_id and promo_id are required' } };
    expect(await provider.confirm(req)).toEqual({ kind: 'RETRY', cause: 'UNEXPECTED', detail: 'http 400' });
  });

  it('proveedor caído (sin conexión) lanza ProviderUnavailableError', async () => {
    const down = new HttpConfirmationProvider('http://127.0.0.1:1');
    await expect(down.confirm(req)).rejects.toBeInstanceOf(ProviderUnavailableError);
  });

  it('respeta el AbortSignal (lo usa el timeout de la capa resiliente)', async () => {
    next = { status: 200, body: { status: 'CONFIRMED' }, delayMs: 500 };
    await expect(provider.confirm(req, AbortSignal.timeout(50))).rejects.toBeInstanceOf(ProviderUnavailableError);
  });
});
