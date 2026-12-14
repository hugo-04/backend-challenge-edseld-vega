export type AppRole = 'all' | 'api' | 'worker';

export interface AppConfig {
  port: number;
  role: AppRole;
  databaseUrl: string;
  dbPoolSize: number;
  runMigrations: boolean;
  validateResponses: boolean;
  provider: {
    url: string;
    timeoutMs: number;
    maxConcurrency: number;
  };
  circuitBreaker: { failureThreshold: number; halfOpenAfterMs: number };
  quarantineSeconds: number;
  retry: { baseMs: number; maxMs: number };
  worker: { pollMs: number; schedulerIntervalMs: number; leaseMarginMs: number };
}

export const APP_CONFIG = Symbol('APP_CONFIG');

function int(env: NodeJS.ProcessEnv, name: string, def: number, min = 0): number {
  const raw = env[name];
  if (raw === undefined || raw === '') return def;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min) {
    throw new Error(`Variable ${name} inválida: "${raw}" (se espera un entero >= ${min})`);
  }
  return value;
}

function bool(env: NodeJS.ProcessEnv, name: string, def: boolean): boolean {
  const raw = env[name];
  if (raw === undefined || raw === '') return def;
  return ['1', 'true', 'yes'].includes(raw.toLowerCase());
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const role = (env.APP_ROLE ?? 'all') as AppRole;
  if (!['all', 'api', 'worker'].includes(role)) {
    throw new Error(`APP_ROLE inválido: "${role}" (all | api | worker)`);
  }
  return {
    port: int(env, 'PORT', 3000, 1),
    role,
    databaseUrl: env.DATABASE_URL ?? 'postgres://cupos:cupos@localhost:5432/cupos',
    dbPoolSize: int(env, 'DB_POOL_SIZE', 20, 1),
    runMigrations: bool(env, 'RUN_MIGRATIONS', true),
    validateResponses: bool(env, 'OPENAPI_VALIDATE_RESPONSES', false),
    provider: {
      url: (env.PROVIDER_URL ?? 'http://localhost:9000').replace(/\/$/, ''),
      // El proveedor tarda 2-8 s y a veces cuelga >40 s.
      timeoutMs: int(env, 'PROVIDER_TIMEOUT_MS', 15000, 100),
      // Medido: 429 por encima de ~20 llamadas simultáneas en total.
      maxConcurrency: int(env, 'PROVIDER_MAX_CONCURRENCY', 20, 1),
    },
    circuitBreaker: {
      failureThreshold: int(env, 'CB_FAILURE_THRESHOLD', 5, 1),
      halfOpenAfterMs: int(env, 'CB_HALF_OPEN_AFTER_MS', 30000, 1),
    },
    quarantineSeconds: int(env, 'QUARANTINE_SECONDS', 600, 0),
    retry: {
      baseMs: int(env, 'RETRY_BASE_MS', 1000, 1),
      maxMs: int(env, 'RETRY_MAX_MS', 60000, 1),
    },
    worker: {
      pollMs: int(env, 'WORKER_POLL_MS', 500, 10),
      schedulerIntervalMs: int(env, 'SCHEDULER_INTERVAL_MS', 1000, 10),
      leaseMarginMs: int(env, 'LEASE_MARGIN_MS', 5000, 0),
    },
  };
}
