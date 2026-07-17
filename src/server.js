'use strict';

require('dotenv').config();

const cron = require('node-cron');
const { createApp } = require('./app');
const { runMigrations } = require('./models/migrations');
const { getPool } = require('./models/db');
const { getRedisClient } = require('./utils/redis');
const { runHourlyAggregation } = require('./workers/hourlyAggregation');
const { runDailyAggregation } = require('./workers/dailyAggregation');
const { runDataRetention } = require('./workers/dataRetention');
const config = require('./config');

const PORT = config.port;

async function start() {
  // ── 1. Wait for DB and Redis to be ready ───────────────────────────────────
  console.log('[Server] Connecting to PostgreSQL...');
  const pool = getPool();
  // Test connection
  await pool.query('SELECT 1');
  console.log('[Server] PostgreSQL connected.');

  console.log('[Server] Connecting to Redis...');
  const redis = getRedisClient();
  await redis.ping();
  console.log('[Server] Redis connected.');

  // ── 2. Run migrations ───────────────────────────────────────────────────────
  await runMigrations();

  // ── 3. Start HTTP server ────────────────────────────────────────────────────
  const app = createApp();
  const server = app.listen(PORT, () => {
    console.log(`[Server] Listening on port ${PORT} (env: ${config.env})`);
  });

  // ── 4. Schedule background workers ─────────────────────────────────────────
  // Hourly aggregation — every 5 minutes
  cron.schedule('*/5 * * * *', async () => {
    console.log('[Cron] Running hourly aggregation...');
    try {
      await runHourlyAggregation();
    } catch (err) {
      console.error('[Cron] Hourly aggregation error:', err.message);
    }
  });

  // Daily aggregation — every day at midnight UTC
  cron.schedule('0 0 * * *', async () => {
    console.log('[Cron] Running daily aggregation...');
    try {
      await runDailyAggregation();
    } catch (err) {
      console.error('[Cron] Daily aggregation error:', err.message);
    }
  });

  // Data retention — every day at 2 AM UTC
  cron.schedule('0 2 * * *', async () => {
    console.log('[Cron] Running data retention...');
    try {
      await runDataRetention();
    } catch (err) {
      console.error('[Cron] Data retention error:', err.message);
    }
  });

  // ── 5. Graceful shutdown ────────────────────────────────────────────────────
  const shutdown = async (signal) => {
    console.log(`\n[Server] ${signal} received. Shutting down gracefully...`);
    server.close(async () => {
      try {
        const { closePool } = require('./models/db');
        const { closeRedis } = require('./utils/redis');
        await closePool();
        await closeRedis();
        console.log('[Server] All connections closed. Exiting.');
        process.exit(0);
      } catch (err) {
        console.error('[Server] Error during shutdown:', err.message);
        process.exit(1);
      }
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

start().catch((err) => {
  console.error('[Server] Startup failed:', err.message);
  process.exit(1);
});
