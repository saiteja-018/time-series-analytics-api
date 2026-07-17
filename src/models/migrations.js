'use strict';

const db = require('./db');

/**
 * Runs all DDL migrations to create tables and indexes if they don't exist.
 * Safe to run on every startup (idempotent).
 */
async function runMigrations() {
  console.log('[Migrations] Running database migrations...');

  // ── Raw Events ─────────────────────────────────────────────────────────────
  await db.query(`
    CREATE TABLE IF NOT EXISTS raw_events (
      id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
      event_type  VARCHAR(50) NOT NULL,
      timestamp   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      metadata    JSONB       NOT NULL DEFAULT '{}'
    )
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_raw_events_timestamp
      ON raw_events (timestamp DESC)
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_raw_events_type
      ON raw_events (event_type)
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_raw_events_type_timestamp
      ON raw_events (event_type, timestamp DESC)
  `);

  // ── Hourly Stats ────────────────────────────────────────────────────────────
  await db.query(`
    CREATE TABLE IF NOT EXISTS hourly_stats (
      id          BIGSERIAL   PRIMARY KEY,
      bucket_time TIMESTAMPTZ NOT NULL,
      event_type  VARCHAR(50) NOT NULL,
      event_count INTEGER     NOT NULL DEFAULT 0,
      CONSTRAINT  uq_hourly_stats UNIQUE (bucket_time, event_type)
    )
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_hourly_stats_bucket
      ON hourly_stats (bucket_time DESC)
  `);

  // ── Daily Stats ─────────────────────────────────────────────────────────────
  await db.query(`
    CREATE TABLE IF NOT EXISTS daily_stats (
      id          BIGSERIAL PRIMARY KEY,
      bucket_date DATE      NOT NULL,
      event_type  VARCHAR(50) NOT NULL,
      event_count INTEGER   NOT NULL DEFAULT 0,
      CONSTRAINT  uq_daily_stats UNIQUE (bucket_date, event_type)
    )
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_daily_stats_bucket
      ON daily_stats (bucket_date DESC)
  `);

  console.log('[Migrations] All migrations completed successfully.');
}

module.exports = { runMigrations };
