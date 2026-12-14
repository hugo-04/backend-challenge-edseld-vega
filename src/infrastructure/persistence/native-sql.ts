// SQL nativo solo donde el ORM no expresa la garantía en una sentencia atómica (o no hay nada que mapear).

// Elegir y tomar el cupo en UNA sentencia con SKIP LOCKED: el ORM lo haría en dos pasos. $1 promoción, $2 reclamo.
export const RESERVE_FREE_SLOT = `
  UPDATE slots SET status = 'HELD', claim_id = $2, updated_at = now()
   WHERE id = (SELECT id FROM slots
                WHERE promotion_id = $1 AND status = 'FREE'
                ORDER BY slot_number
                LIMIT 1
                FOR UPDATE SKIP LOCKED)
  RETURNING id`;

// Elegir y arrendar en UNA sentencia: dos workers nunca toman el mismo reclamo. $1 límite, $2 arriendo en ms.
export const LEASE_PENDING_CLAIMS = `
  UPDATE claims
     SET locked_until = now() + make_interval(secs => $2::double precision / 1000),
         attempts = attempts + 1,
         updated_at = now()
   WHERE id IN (SELECT id FROM claims
                 WHERE status = 'PENDING'
                   AND next_attempt_at <= now()
                   AND (locked_until IS NULL OR locked_until < now())
                 ORDER BY next_attempt_at, seq
                 LIMIT $1
                 FOR UPDATE SKIP LOCKED)
  RETURNING id, promotion_id, user_id, attempts`;

// generate_series crea hasta 100 000 cupos sin armar N objetos en memoria. $1 promoción, $2 N.
export const CREATE_PROMOTION_SLOTS = `
  INSERT INTO slots (promotion_id, slot_number, status)
  SELECT $1, n, 'FREE' FROM generate_series(1, $2::int) AS n`;

// Los advisory locks no tienen equivalente en el ORM. $1 clave.
export const TRY_ADVISORY_XACT_LOCK = `SELECT pg_try_advisory_xact_lock($1) AS ok`;

export const SELECT_DATABASE_NOW = `SELECT now() AS now`;

export const SELECT_ONE = `SELECT 1`;
