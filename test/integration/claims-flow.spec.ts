import request from 'supertest';
import { ConfirmationQueue } from '../../src/application/ports/confirmation-queue';
import { assertNoOverAllocation, createTestApp, describeDb, runDispatcher, sleep, TestContext } from './helpers';

describeDb('Flujo de reclamos (Postgres real, proveedor falso, respuestas validadas contra el contrato)', () => {
  let ctx: TestContext;
  const http = () => request(ctx.app.getHttpServer());

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  afterAll(async () => {
    await ctx.app.close();
  });
  beforeEach(async () => {
    await ctx.ds.query('TRUNCATE promotions, claims, slots CASCADE');
    ctx.provider.reset();
  });

  async function createPromo(totalSlots: number, endsInMs = 3600_000) {
    const res = await http()
      .post('/promotions')
      .send({ name: 'Promo test', totalSlots, endsAt: new Date(Date.now() + endsInMs).toISOString() })
      .expect(201);
    return res.body.id as string;
  }
  const claim = (promoId: string, userId: string) => http().post(`/promotions/${promoId}/claims`).send({ userId });
  const getClaim = async (id: string) => (await http().get(`/claims/${id}`).expect(200)).body;
  const report = async (id: string) => (await http().get(`/promotions/${id}/report`).expect(200)).body;

  describe('el contrato rechaza peticiones inválidas con 400', () => {
    it('cuerpo de promoción inválido', async () => {
      const res = await http().post('/promotions').send({ name: 'x', totalSlots: 0, endsAt: 'mañana' }).expect(400);
      expect(res.body.error).toBe('VALIDATION_ERROR');
    });

    it('campo no declarado en el contrato', async () => {
      const promo = await createPromo(1);
      await http().post(`/promotions/${promo}/claims`).send({ userId: 'u-1', extra: true }).expect(400);
    });

    it('uuid inválido en la ruta', async () => {
      await http().get('/claims/no-es-uuid').expect(400);
      await claim('no-es-uuid', 'u-1').expect(400);
    });

    it('userId vacío', async () => {
      const promo = await createPromo(1);
      await claim(promo, '').expect(400);
    });
  });

  it('crea la promoción con sus datos y vigente', async () => {
    const endsAt = new Date(Date.now() + 3600_000).toISOString();
    const res = await http().post('/promotions').send({ name: 'Navidad', totalSlots: 3, endsAt }).expect(201);
    expect(res.body).toMatchObject({ name: 'Navidad', totalSlots: 3, active: true });
    expect((await http().get(`/promotions/${res.body.id}`).expect(200)).body).toEqual(res.body);
    expect((await report(res.body.id)).slots).toMatchObject({ total: 3, free: 3 });
  });

  it('una ventana inválida es 400 de dominio', async () => {
    const res = await http()
      .post('/promotions')
      .send({ name: 'x', totalSlots: 1, startsAt: '2026-12-25T00:00:00Z', endsAt: '2026-12-24T00:00:00Z' })
      .expect(400);
    expect(res.body.error).toBe('INVALID_PROMOTION_WINDOW');
  });

  it('reclamar responde de inmediato PENDING y el dispatcher lo confirma', async () => {
    const promo = await createPromo(1);
    const res = await claim(promo, 'u-1').expect(201);
    expect(res.body).toMatchObject({ status: 'PENDING', userId: 'u-1', reassigned: false, waitlistPosition: null });

    await runDispatcher(ctx);
    expect((await getClaim(res.body.id)).status).toBe('CONFIRMED');
    expect(ctx.provider.calls).toEqual([{ claimRef: res.body.id, userId: 'u-1', promoId: promo }]);
    expect((await report(promo)).slots).toMatchObject({ confirmed: 1, held: 0 });
  });

  it('un reclamo por persona: el segundo intento devuelve el mismo reclamo con 200', async () => {
    const promo = await createPromo(5);
    const first = await claim(promo, 'u-1').expect(201);
    const second = await claim(promo, 'u-1').expect(200);
    expect(second.body.id).toBe(first.body.id);
    expect((await report(promo)).slots.held).toBe(1);
  });

  it('sin cupos libres queda en espera, con su posición', async () => {
    const promo = await createPromo(2);
    await claim(promo, 'u-1').expect(201);
    await claim(promo, 'u-2').expect(201);
    const third = await claim(promo, 'u-3').expect(201);
    const fourth = await claim(promo, 'u-4').expect(201);
    expect(third.body).toMatchObject({ status: 'WAITING', waitlistPosition: 1 });
    expect(fourth.body).toMatchObject({ status: 'WAITING', waitlistPosition: 2 });
    await assertNoOverAllocation(ctx.ds, promo);
  });

  it('rechazo: FAILED, cuarentena y luego el cupo pasa al primero en espera (FIFO)', async () => {
    const promo = await createPromo(1);
    const a = (await claim(promo, 'u-a')).body;
    const b = (await claim(promo, 'u-b')).body;
    const c = (await claim(promo, 'u-c')).body;
    expect([a.status, b.status, c.status]).toEqual(['PENDING', 'WAITING', 'WAITING']);

    ctx.provider.decide = () => ({ kind: 'REJECTED' });
    await runDispatcher(ctx);
    expect(await getClaim(a.id)).toMatchObject({ status: 'FAILED', failureReason: 'REJECTED_BY_PROVIDER' });
    let r = await report(promo);
    expect(r.slots.quarantine).toBe(1);
    expect(r.claims.waiting).toBe(2);

    await ctx.maintenance.tick();
    expect((await getClaim(b.id)).status).toBe('WAITING');

    await sleep(1100); // QUARANTINE_SECONDS=1 en pruebas
    await ctx.maintenance.tick();
    expect(await getClaim(b.id)).toMatchObject({ status: 'PENDING', reassigned: true });
    expect(await getClaim(c.id)).toMatchObject({ status: 'WAITING', waitlistPosition: 1 });
    r = await report(promo);
    expect(r.claims).toMatchObject({ pending: 1, pendingReassigned: 1, waiting: 1, failed: 1 });

    // También rechaza el reasignado: vuelve a cuarentena y pasa a "c".
    await runDispatcher(ctx);
    expect((await getClaim(b.id)).status).toBe('FAILED');
    await sleep(1100);
    await ctx.maintenance.tick();
    ctx.provider.decide = () => ({ kind: 'CONFIRMED' });
    await runDispatcher(ctx);
    expect(await getClaim(c.id)).toMatchObject({ status: 'CONFIRMED', reassigned: true });
    await assertNoOverAllocation(ctx.ds, promo);
  });

  it('si nadie espera, al terminar la cuarentena el cupo vuelve a estar libre', async () => {
    const promo = await createPromo(1);
    await claim(promo, 'u-a');
    ctx.provider.decide = () => ({ kind: 'REJECTED' });
    await runDispatcher(ctx);
    await sleep(1100);
    await ctx.maintenance.tick();
    expect((await report(promo)).slots).toMatchObject({ free: 1, quarantine: 0 });
  });

  it('un reclamo FAILED es definitivo: no se puede volver a reclamar', async () => {
    const promo = await createPromo(2);
    const a = (await claim(promo, 'u-a')).body;
    ctx.provider.decide = () => ({ kind: 'REJECTED' });
    await runDispatcher(ctx);
    const again = await claim(promo, 'u-a').expect(200);
    expect(again.body).toMatchObject({ id: a.id, status: 'FAILED', failureReason: 'REJECTED_BY_PROVIDER' });
  });

  it('fallas transitorias del proveedor: sigue PENDING y se reintenta con el mismo claim_ref', async () => {
    const promo = await createPromo(1);
    const a = (await claim(promo, 'u-a')).body;
    let n = 0;
    ctx.provider.decide = () =>
      ++n < 3 ? { kind: 'RETRY', cause: 'TRANSIENT', detail: 'http 503' } : { kind: 'CONFIRMED' };

    for (let i = 0; i < 20 && (await getClaim(a.id)).status === 'PENDING'; i++) {
      await runDispatcher(ctx);
      await sleep(60);
    }
    expect((await getClaim(a.id)).status).toBe('CONFIRMED');
    expect(new Set(ctx.provider.calls.map((c) => c.claimRef))).toEqual(new Set([a.id]));
    expect(ctx.provider.calls.length).toBe(3);
  });

  it('con el circuit breaker abierto (capacidad 0) no se llama al proveedor y el reclamo sigue PENDING', async () => {
    const promo = await createPromo(1);
    const a = (await claim(promo, 'u-a')).body;
    ctx.provider.capacity = 0;
    expect(await ctx.dispatcher.tick()).toBe(0);
    expect(ctx.provider.calls).toEqual([]);
    expect((await getClaim(a.id)).status).toBe('PENDING');
    const [{ attempts }] = await ctx.ds.query(`SELECT attempts FROM claims WHERE id = $1`, [a.id]);
    expect(attempts).toBe(0); // no gastó intentos

    ctx.provider.capacity = null; // se cierra el breaker
    await runDispatcher(ctx);
    expect((await getClaim(a.id)).status).toBe('CONFIRMED');
  });

  it('si el worker muere a mitad de una llamada, otro retoma el reclamo al vencer el arriendo', async () => {
    const promo = await createPromo(1);
    const a = (await claim(promo, 'u-a')).body;
    // Worker que tomó el reclamo y se cayó.
    const queue = ctx.app.get(ConfirmationQueue);
    expect(await queue.lease(10, 60_000)).toHaveLength(1);
    expect(await ctx.dispatcher.tick()).toBe(0); // está arrendado: nadie más lo toma

    await ctx.ds.query(`UPDATE claims SET locked_until = now() - interval '1 second' WHERE id = $1`, [a.id]);
    await runDispatcher(ctx);
    expect((await getClaim(a.id)).status).toBe('CONFIRMED');
  });

  it('fin de vigencia: no acepta reclamos, la espera pasa a FAILED y los pendientes se siguen confirmando', async () => {
    const promo = await createPromo(1, 1500);
    const a = (await claim(promo, 'u-a')).body;
    const b = (await claim(promo, 'u-b')).body;
    expect(b.status).toBe('WAITING');

    await sleep(1600);
    const late = await claim(promo, 'u-late').expect(409);
    expect(late.body.error).toBe('PROMOTION_ENDED');
    expect((await claim(promo, 'u-a').expect(200)).body.id).toBe(a.id);

    await ctx.maintenance.tick();
    expect(await getClaim(b.id)).toMatchObject({ status: 'FAILED', failureReason: 'PROMOTION_EXPIRED' });

    await runDispatcher(ctx);
    expect((await getClaim(a.id)).status).toBe('CONFIRMED');
    expect((await http().get(`/promotions/${promo}`).expect(200)).body.active).toBe(false);
    expect((await report(promo)).claims).toMatchObject({ confirmed: 1, failedPromotionExpired: 1 });
  });

  it('antes del inicio: 409 PROMOTION_NOT_STARTED', async () => {
    const startsAt = new Date(Date.now() + 3600_000).toISOString();
    const endsAt = new Date(Date.now() + 7200_000).toISOString();
    const promo = (await http().post('/promotions').send({ name: 'Futura', totalSlots: 1, startsAt, endsAt }).expect(201)).body;
    expect(promo.active).toBe(false);
    expect((await claim(promo.id, 'u-1').expect(409)).body.error).toBe('PROMOTION_NOT_STARTED');
  });

  it('tras la vigencia, un cupo en cuarentena no se reasigna', async () => {
    const promo = await createPromo(1, 1500);
    await claim(promo, 'u-a');
    const b = (await claim(promo, 'u-b')).body;
    ctx.provider.decide = () => ({ kind: 'REJECTED' });
    await runDispatcher(ctx);
    await sleep(1600); // vence la promoción y la cuarentena
    await ctx.maintenance.tick();
    expect((await getClaim(b.id)).status).toBe('FAILED');
    expect((await report(promo)).claims.pending).toBe(0);
  });

  it('404 para promoción o reclamo inexistente', async () => {
    const fake = '00000000-0000-4000-8000-000000000000';
    expect((await claim(fake, 'u-1').expect(404)).body.error).toBe('PROMOTION_NOT_FOUND');
    expect((await http().get(`/claims/${fake}`).expect(404)).body.error).toBe('CLAIM_NOT_FOUND');
    await http().get(`/promotions/${fake}/report`).expect(404);
  });
});
