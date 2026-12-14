import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Esquema inicial.
 *
 * Las reglas de negocio críticas viven también en la base de datos (UNIQUE, CHECK),
 * para que ni un bug en el código pueda romperlas.
 */
export class InitSchema1734134400000 implements MigrationInterface {
  name = 'InitSchema1734134400000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE promotions (
        id          uuid PRIMARY KEY,
        name        text NOT NULL,
        total_slots int  NOT NULL CHECK (total_slots > 0),
        starts_at   timestamptz NOT NULL,
        ends_at     timestamptz NOT NULL,
        created_at  timestamptz NOT NULL DEFAULT now(),
        CHECK (ends_at > starts_at)
      )`);

    await q.query(`
      CREATE TABLE claims (
        id              uuid PRIMARY KEY,
        seq             bigserial NOT NULL UNIQUE,
        promotion_id    uuid NOT NULL REFERENCES promotions(id),
        user_id         text NOT NULL,
        status          text NOT NULL CHECK (status IN ('PENDING','CONFIRMED','WAITING','FAILED')),
        slot_id         uuid NULL,
        reassigned      boolean NOT NULL DEFAULT false,
        failure_reason  text NULL CHECK (failure_reason IN ('REJECTED_BY_PROVIDER','PROMOTION_EXPIRED')),
        attempts        int NOT NULL DEFAULT 0,
        next_attempt_at timestamptz NULL,
        locked_until    timestamptz NULL,
        last_error      text NULL,
        created_at      timestamptz NOT NULL DEFAULT now(),
        updated_at      timestamptz NOT NULL DEFAULT now(),
        -- Un reclamo por persona y promoción (también impide volver a reclamar tras FAILED).
        CONSTRAINT claims_one_per_user UNIQUE (promotion_id, user_id),
        -- Solo PENDING y CONFIRMED ocupan cupo.
        CONSTRAINT claims_slot_matches_status
          CHECK ((status IN ('PENDING','CONFIRMED')) = (slot_id IS NOT NULL))
      )`);

    await q.query(`
      CREATE TABLE slots (
        id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        promotion_id     uuid NOT NULL REFERENCES promotions(id),
        slot_number      int  NOT NULL,
        status           text NOT NULL CHECK (status IN ('FREE','HELD','CONFIRMED','QUARANTINE')),
        claim_id         uuid NULL REFERENCES claims(id),
        quarantine_until timestamptz NULL,
        updated_at       timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT slots_number_uq UNIQUE (promotion_id, slot_number),
        CONSTRAINT slots_claim_matches_status
          CHECK ((status IN ('HELD','CONFIRMED')) = (claim_id IS NOT NULL)),
        CONSTRAINT slots_quarantine_matches_status
          CHECK ((status = 'QUARANTINE') = (quarantine_until IS NOT NULL))
      )`);

    await q.query(`ALTER TABLE claims ADD CONSTRAINT claims_slot_fk FOREIGN KEY (slot_id) REFERENCES slots(id)`);

    // Un cupo no puede estar en dos reclamos, ni un reclamo en dos cupos.
    await q.query(`CREATE UNIQUE INDEX slots_claim_uq ON slots (claim_id) WHERE claim_id IS NOT NULL`);
    await q.query(`CREATE UNIQUE INDEX claims_slot_uq ON claims (slot_id) WHERE slot_id IS NOT NULL`);

    // Índices parciales para las consultas calientes.
    await q.query(`CREATE INDEX slots_free_idx ON slots (promotion_id, slot_number) WHERE status = 'FREE'`);
    await q.query(`CREATE INDEX slots_quarantine_idx ON slots (quarantine_until) WHERE status = 'QUARANTINE'`);
    await q.query(`CREATE INDEX claims_dispatch_idx ON claims (next_attempt_at, seq) WHERE status = 'PENDING'`);
    await q.query(`CREATE INDEX claims_waiting_idx ON claims (promotion_id, seq) WHERE status = 'WAITING'`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE claims DROP CONSTRAINT claims_slot_fk`);
    await q.query(`DROP TABLE slots`);
    await q.query(`DROP TABLE claims`);
    await q.query(`DROP TABLE promotions`);
  }
}
