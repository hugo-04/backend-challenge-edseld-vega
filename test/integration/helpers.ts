import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import {
  ConfirmationProvider,
  ConfirmationRequest,
  ProviderCircuitState,
  ProviderOutcome,
} from '../../src/application/ports/confirmation-provider';
import { AppModule } from '../../src/bootstrap/app.module';
import { APP_CONFIG, AppConfig } from '../../src/infrastructure/config/app-config';
import { configureHttpApp } from '../../src/presentation/http/http-app.setup';
import { ConfirmationDispatcherJob } from '../../src/presentation/jobs/confirmation-dispatcher.job';
import { SlotMaintenanceJob } from '../../src/presentation/jobs/slot-maintenance.job';

/** Necesitan DATABASE_URL. */
export const DB_URL = process.env.DATABASE_URL;
export const describeDb = DB_URL ? describe : describe.skip;

export class FakeProvider extends ConfirmationProvider {
  calls: ConfirmationRequest[] = [];
  inFlight = 0;
  /** null = bulkhead de 20; 0 = breaker abierto. */
  capacity: number | null = null;
  decide: (req: ConfirmationRequest) => ProviderOutcome | Promise<ProviderOutcome> = () => ({ kind: 'CONFIRMED' });

  async confirm(req: ConfirmationRequest): Promise<ProviderOutcome> {
    this.calls.push(req);
    this.inFlight++;
    try {
      return await this.decide(req);
    } finally {
      this.inFlight--;
    }
  }

  availableCapacity(): number {
    return this.capacity ?? Math.max(0, 20 - this.inFlight);
  }

  circuitState(): ProviderCircuitState {
    return this.capacity === 0 ? 'OPEN' : 'CLOSED';
  }

  reset(): void {
    this.calls = [];
    this.capacity = null;
    this.decide = () => ({ kind: 'CONFIRMED' });
  }
}

export interface TestContext {
  app: NestExpressApplication;
  ds: DataSource;
  dispatcher: ConfirmationDispatcherJob;
  maintenance: SlotMaintenanceJob;
  provider: FakeProvider;
}

/** Sin loops (se usa tick()) y validando cada respuesta contra el contrato. */
export async function createTestApp(env: Record<string, string> = {}): Promise<TestContext> {
  Object.assign(process.env, {
    APP_ROLE: 'api',
    DATABASE_URL: DB_URL,
    OPENAPI_VALIDATE_RESPONSES: 'true',
    QUARANTINE_SECONDS: '1',
    RETRY_BASE_MS: '10',
    RETRY_MAX_MS: '50',
    DB_POOL_SIZE: '30',
    ...env,
  });
  const provider = new FakeProvider();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ConfirmationProvider)
    .useValue(provider)
    .compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ logger: ['error'] });
  configureHttpApp(app, app.get<AppConfig>(APP_CONFIG));
  await app.init();
  const ds = app.get(DataSource);
  await ds.query('TRUNCATE promotions, claims, slots CASCADE');
  return {
    app,
    ds,
    dispatcher: app.get(ConfirmationDispatcherJob),
    maintenance: app.get(SlotMaintenanceJob),
    provider,
  };
}

export async function runDispatcher(ctx: TestContext): Promise<void> {
  while ((await ctx.dispatcher.tick()) > 0) await ctx.dispatcher.drain();
  await ctx.dispatcher.drain();
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function assertNoOverAllocation(ds: DataSource, promotionId: string): Promise<void> {
  const [r] = await ds.query(
    `SELECT p.total_slots,
            (SELECT count(*)::int FROM claims c WHERE c.promotion_id = p.id AND c.status IN ('PENDING','CONFIRMED')) AS holding,
            (SELECT count(*)::int FROM slots s WHERE s.promotion_id = p.id) AS slot_rows,
            (SELECT count(*)::int FROM slots s WHERE s.promotion_id = p.id AND s.status IN ('HELD','CONFIRMED')) AS taken
       FROM promotions p WHERE p.id = $1`,
    [promotionId],
  );
  expect(r.slot_rows).toBe(r.total_slots);
  expect(r.holding).toBeLessThanOrEqual(r.total_slots);
  expect(r.taken).toBe(r.holding);
}
