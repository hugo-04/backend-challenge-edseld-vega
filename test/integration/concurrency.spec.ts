import { AddressInfo } from 'node:net';
import { ConfirmClaimUseCase } from '../../src/application/use-cases/confirmation/confirm-claim.use-case';
import { LeasePendingConfirmationsUseCase } from '../../src/application/use-cases/confirmation/lease-pending-confirmations.use-case';
import { APP_CONFIG } from '../../src/infrastructure/config/app-config';
import { ConfirmationDispatcherJob } from '../../src/presentation/jobs/confirmation-dispatcher.job';
import { assertNoOverAllocation, createTestApp, describeDb, sleep, TestContext } from './helpers';

/** Nunca se asignan cupos de más (Postgres y HTTP reales, ~30 % de rechazos). */
describeDb('Concurrencia', () => {
  let ctx: TestContext;
  let baseUrl: string;

  beforeAll(async () => {
    // Sin validar respuestas: se mide la reserva bajo carga.
    ctx = await createTestApp({ QUARANTINE_SECONDS: '0', OPENAPI_VALIDATE_RESPONSES: 'false' });
    await ctx.app.listen(0);
    baseUrl = `http://127.0.0.1:${(ctx.app.getHttpServer().address() as AddressInfo).port}`;
  });
  afterAll(async () => {
    await ctx.app.close();
  });

  it('1000 reclamos simultáneos (más 200 duplicados) contra 50 cupos: nunca más de 50 asignados', async () => {
    const TOTAL = 50;
    const USERS = 1000;
    const promo = await fetch(`${baseUrl}/promotions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Carga', totalSlots: TOTAL, endsAt: new Date(Date.now() + 3600_000).toISOString() }),
    }).then((r) => r.json() as Promise<{ id: string }>);

    const userIds = [...Array.from({ length: USERS }, (_, i) => `u-${i}`), ...Array.from({ length: 200 }, (_, i) => `u-${i}`)];
    const latencies: number[] = [];
    const responses = await Promise.all(
      userIds.map(async (userId) => {
        const t0 = Date.now();
        const res = await fetch(`${baseUrl}/promotions/${promo.id}/claims`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId }),
        });
        latencies.push(Date.now() - t0);
        return { code: res.status, body: (await res.json()) as { id: string } };
      }),
    );

    expect(responses.every((r) => r.code === 201 || r.code === 200)).toBe(true);
    const ids = new Set(responses.map((r) => r.body.id));
    expect(ids.size).toBe(USERS); // los duplicados recibieron el mismo reclamo

    const [counts] = await ctx.ds.query(
      `SELECT count(*) FILTER (WHERE status = 'PENDING')::int AS pending,
              count(*) FILTER (WHERE status = 'WAITING')::int AS waiting
         FROM claims WHERE promotion_id = $1`,
      [promo.id],
    );
    expect(counts).toEqual({ pending: TOTAL, waiting: USERS - TOTAL });
    await assertNoOverAllocation(ctx.ds, promo.id);

    latencies.sort((a, b) => a - b);
    // Informativo: ráfaga en un solo proceso, no 300 req/s sostenidos.
    console.log(
      `Latencia de reclamar: p50=${latencies[Math.floor(latencies.length / 2)]} ms, p99=${latencies[Math.floor(latencies.length * 0.99)]} ms`,
    );

    // Dos dispatchers compitiendo, como dos instancias.
    ctx.provider.decide = async () => {
      await sleep(5 + Math.random() * 20);
      return Math.random() < 0.3 ? { kind: 'REJECTED' } : { kind: 'CONFIRMED' };
    };
    const second = new ConfirmationDispatcherJob(
      ctx.app.get(LeasePendingConfirmationsUseCase),
      ctx.app.get(ConfirmClaimUseCase),
      ctx.app.get(APP_CONFIG),
    );

    for (let i = 0; i < 400; i++) {
      await Promise.all([ctx.dispatcher.tick(), second.tick(), ctx.maintenance.tick()]);
      await assertNoOverAllocation(ctx.ds, promo.id);
      const [{ open, confirmed }] = await ctx.ds.query(
        `SELECT count(*) FILTER (WHERE status IN ('PENDING', 'WAITING'))::int AS open,
                count(*) FILTER (WHERE status = 'CONFIRMED')::int AS confirmed
           FROM claims WHERE promotion_id = $1`,
        [promo.id],
      );
      if (confirmed === TOTAL || open === 0) break;
      await sleep(20);
    }
    await Promise.all([ctx.dispatcher.drain(), second.drain()]);

    const [final] = await ctx.ds.query(
      `SELECT count(*) FILTER (WHERE status = 'CONFIRMED')::int AS confirmed,
              count(*) FILTER (WHERE status = 'FAILED')::int AS failed
         FROM claims WHERE promotion_id = $1`,
      [promo.id],
    );
    expect(final.confirmed).toBe(TOTAL);
    await assertNoOverAllocation(ctx.ds, promo.id);

    // Nunca tomaron el mismo reclamo.
    const refs = ctx.provider.calls.map((c) => c.claimRef);
    expect(new Set(refs).size).toBe(refs.length);
    expect(final.failed).toBe(refs.length - TOTAL);
  }, 120_000);
});
