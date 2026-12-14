import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { ConfirmationProvider } from '../../../src/application/ports/confirmation-provider';
import { DatabaseHealth } from '../../../src/application/ports/health';
import { ClaimSlotUseCase } from '../../../src/application/use-cases/claims/claim-slot.use-case';
import { GetClaimUseCase } from '../../../src/application/use-cases/claims/get-claim.use-case';
import { CreatePromotionUseCase } from '../../../src/application/use-cases/promotions/create-promotion.use-case';
import { GetPromotionReportUseCase } from '../../../src/application/use-cases/promotions/get-promotion-report.use-case';
import { GetPromotionUseCase } from '../../../src/application/use-cases/promotions/get-promotion.use-case';
import { ClaimStatus } from '../../../src/domain/claim/claim';
import { ClaimNotFoundError } from '../../../src/domain/claim/claim.errors';
import { InvalidPromotionWindowError, PromotionEndedError, PromotionNotFoundError } from '../../../src/domain/promotion/promotion.errors';
import { APP_CONFIG, loadConfig } from '../../../src/infrastructure/config/app-config';
import { HTTP_CONTROLLERS } from '../../../src/presentation/http/controllers';
import { configureHttpApp } from '../../../src/presentation/http/http-app.setup';
import { aClaim, aPromotion, aReport, CLAIM_ID, PROMO_ID } from './fixtures';
import { HttpMapper } from '../../../src/presentation/http/mappers/http.mapper';

/** App real con casos de uso falsos, validando peticiones y respuestas. */
describe('HTTP + contrato OpenAPI (casos de uso falsos)', () => {
  let app: NestExpressApplication;
  const fakes = {
    createPromotion: { execute: jest.fn() },
    getPromotion: { execute: jest.fn() },
    getReport: { execute: jest.fn() },
    claimSlot: { execute: jest.fn() },
    getClaim: { execute: jest.fn() },
    database: { isUp: jest.fn() },
    provider: { circuitState: jest.fn(() => 'CLOSED'), availableCapacity: jest.fn(), confirm: jest.fn() },
  };
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    const config = loadConfig({ APP_ROLE: 'worker', OPENAPI_VALIDATE_RESPONSES: 'true' });
    const moduleRef = await Test.createTestingModule({
      controllers: HTTP_CONTROLLERS,
      providers: [
        HttpMapper,
        { provide: CreatePromotionUseCase, useValue: fakes.createPromotion },
        { provide: GetPromotionUseCase, useValue: fakes.getPromotion },
        { provide: GetPromotionReportUseCase, useValue: fakes.getReport },
        { provide: ClaimSlotUseCase, useValue: fakes.claimSlot },
        { provide: GetClaimUseCase, useValue: fakes.getClaim },
        { provide: DatabaseHealth, useValue: fakes.database },
        { provide: ConfirmationProvider, useValue: fakes.provider },
        { provide: APP_CONFIG, useValue: config },
      ],
    }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
    configureHttpApp(app, config);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => jest.clearAllMocks());

  describe('POST /promotions', () => {
    const valid = { name: 'Navidad 2026', totalSlots: 500, endsAt: '2026-12-24T17:00:00Z' };

    it('201 con una petición válida; el controlador recibe el comando tipado', async () => {
      fakes.createPromotion.execute.mockResolvedValue({ promotion: aPromotion(), active: true });
      const res = await http().post('/promotions').send(valid).expect(201);
      expect(res.body).toMatchObject({ id: PROMO_ID, totalSlots: 500, active: true });
      expect(fakes.createPromotion.execute).toHaveBeenCalledWith({
        name: 'Navidad 2026',
        totalSlots: 500,
        startsAt: null,
        endsAt: new Date('2026-12-24T17:00:00Z'),
      });
    });

    it.each([
      ['campo desconocido', { ...valid, extra: 1 }],
      ['totalSlots 0', { ...valid, totalSlots: 0 }],
      ['totalSlots no entero', { ...valid, totalSlots: 1.5 }],
      ['totalSlots como texto', { ...valid, totalSlots: '5' }],
      ['fecha inválida', { ...valid, endsAt: 'mañana' }],
      ['falta endsAt', { name: 'x', totalSlots: 1 }],
      ['nombre vacío', { ...valid, name: '' }],
    ])('400 VALIDATION_ERROR por %s, sin llegar al caso de uso', async (_case, body) => {
      const res = await http().post('/promotions').send(body).expect(400);
      expect(res.body.error).toBe('VALIDATION_ERROR');
      expect(res.body.details.length).toBeGreaterThan(0);
      expect(fakes.createPromotion.execute).not.toHaveBeenCalled();
    });

    it('400 INVALID_JSON con un cuerpo mal formado', async () => {
      const res = await http()
        .post('/promotions')
        .set('Content-Type', 'application/json')
        .send('{"name":')
        .expect(400);
      expect(res.body.error).toBe('INVALID_JSON');
    });

    it('415 si no es JSON', async () => {
      const res = await http().post('/promotions').set('Content-Type', 'text/plain').send('hola').expect(415);
      expect(res.body.error).toBe('UNSUPPORTED_MEDIA_TYPE');
    });

    it('un error de dominio (ventana inválida) sale como 400 con su código', async () => {
      fakes.createPromotion.execute.mockRejectedValue(new InvalidPromotionWindowError());
      const res = await http().post('/promotions').send(valid).expect(400);
      expect(res.body.error).toBe('INVALID_PROMOTION_WINDOW');
    });
  });

  describe('promociones por id', () => {
    it('400 si el id no es un uuid (lo valida el contrato)', async () => {
      const res = await http().get('/promotions/no-es-uuid').expect(400);
      expect(res.body.error).toBe('VALIDATION_ERROR');
      expect(res.body.details[0].path).toContain('promotionId');
      expect(fakes.getPromotion.execute).not.toHaveBeenCalled();
    });

    it('200 y 404', async () => {
      fakes.getPromotion.execute.mockResolvedValueOnce({ promotion: aPromotion(), active: false });
      await http().get(`/promotions/${PROMO_ID}`).expect(200);
      fakes.getPromotion.execute.mockRejectedValueOnce(new PromotionNotFoundError(PROMO_ID));
      const res = await http().get(`/promotions/${PROMO_ID}`).expect(404);
      expect(res.body.error).toBe('PROMOTION_NOT_FOUND');
    });

    it('reporte', async () => {
      fakes.getReport.execute.mockResolvedValue(aReport());
      const res = await http().get(`/promotions/${PROMO_ID}/report`).expect(200);
      expect(res.body.slots.quarantine).toBe(5);
      expect(fakes.getReport.execute).toHaveBeenCalledWith(PROMO_ID);
    });
  });

  describe('reclamos', () => {
    it('201 si es nuevo y 200 si ya existía', async () => {
      fakes.claimSlot.execute.mockResolvedValueOnce({ claim: aClaim(), created: true });
      const created = await http().post(`/promotions/${PROMO_ID}/claims`).send({ userId: 'u-1029' }).expect(201);
      expect(created.body).toMatchObject({ id: CLAIM_ID, status: 'PENDING' });
      expect(fakes.claimSlot.execute).toHaveBeenCalledWith({ promotionId: PROMO_ID, userId: 'u-1029' });

      fakes.claimSlot.execute.mockResolvedValueOnce({ claim: aClaim(), created: false });
      await http().post(`/promotions/${PROMO_ID}/claims`).send({ userId: 'u-1029' }).expect(200);
    });

    it('400 sin userId o con userId demasiado largo', async () => {
      await http().post(`/promotions/${PROMO_ID}/claims`).send({}).expect(400);
      await http().post(`/promotions/${PROMO_ID}/claims`).send({ userId: 'x'.repeat(101) }).expect(400);
      expect(fakes.claimSlot.execute).not.toHaveBeenCalled();
    });

    it('409 si la promoción terminó', async () => {
      fakes.claimSlot.execute.mockRejectedValue(new PromotionEndedError(PROMO_ID));
      const res = await http().post(`/promotions/${PROMO_ID}/claims`).send({ userId: 'u-1' }).expect(409);
      expect(res.body.error).toBe('PROMOTION_ENDED');
    });

    it('GET /claims/{claimId}: 200, 404 y 400', async () => {
      fakes.getClaim.execute.mockResolvedValueOnce(aClaim({ status: ClaimStatus.WAITING, waitlistPosition: 2 }));
      const ok = await http().get(`/claims/${CLAIM_ID}`).expect(200);
      expect(ok.body).toMatchObject({ status: 'WAITING', waitlistPosition: 2 });

      fakes.getClaim.execute.mockRejectedValueOnce(new ClaimNotFoundError(CLAIM_ID));
      expect((await http().get(`/claims/${CLAIM_ID}`).expect(404)).body.error).toBe('CLAIM_NOT_FOUND');

      await http().get('/claims/123').expect(400);
    });

    it('SSE: emite el estado y se cierra al llegar a un estado final', async () => {
      fakes.getClaim.execute.mockResolvedValue(aClaim({ status: ClaimStatus.CONFIRMED }));
      const res = await http().get(`/claims/${CLAIM_ID}/events`).expect(200);
      expect(res.headers['content-type']).toContain('text/event-stream');
      expect(res.text).toContain('"status":"CONFIRMED"');
    });

    it('SSE: 404 si el reclamo no existe', async () => {
      fakes.getClaim.execute.mockRejectedValue(new ClaimNotFoundError(CLAIM_ID));
      const res = await http().get(`/claims/${CLAIM_ID}/events`).expect(404);
      expect(res.body.error).toBe('CLAIM_NOT_FOUND');
    });
  });

  describe('salud, documentación y rutas fuera del contrato', () => {
    it('200 con el estado del breaker en el worker; 503 si la base no responde', async () => {
      fakes.database.isUp.mockResolvedValueOnce(true);
      expect((await http().get('/health').expect(200)).body).toEqual({
        status: 'ok',
        role: 'worker',
        providerCircuit: 'CLOSED',
      });
      fakes.database.isUp.mockResolvedValueOnce(false);
      expect((await http().get('/health').expect(503)).body.error).toBe('DATABASE_UNAVAILABLE');
    });

    it('/docs/openapi.json sirve el mismo contrato', async () => {
      const res = await http().get('/docs/openapi.json').expect(200);
      expect(res.body.info.title).toBe('Cupos limitados');
      expect(Object.keys(res.body.paths)).toContain('/promotions/{promotionId}/claims');
    });

    it('una ruta inexistente responde 404 con el formato Error', async () => {
      const res = await http().get('/no-existe').expect(404);
      expect(res.body).toMatchObject({ error: 'NOT_FOUND' });
    });
  });

  it('si un controlador devolviera algo fuera del contrato, la validación de respuestas lo detecta', async () => {
    fakes.getPromotion.execute.mockResolvedValue({ promotion: aPromotion(), active: 'sí' });
    const res = await http().get(`/promotions/${PROMO_ID}`).expect(500);
    expect(res.body.error).toBe('RESPONSE_CONTRACT_VIOLATION');
  });
});
