'use strict';

const express = require('express');
const eventsRouter = require('./api/routes/events');
const analyticsRouter = require('./api/routes/analytics');

/**
 * Creates and configures the Express application.
 * @returns {express.Application}
 */
function createApp() {
  const app = express();

  // ── Body Parsing ────────────────────────────────────────────────────────────
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false }));

  // ── Security Headers ────────────────────────────────────────────────────────
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    next();
  });

  // ── Health Check ────────────────────────────────────────────────────────────
  app.get('/health', (req, res) => {
    res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // ── API Routes ──────────────────────────────────────────────────────────────
  app.use('/events', eventsRouter);
  app.use('/analytics', analyticsRouter);

  // Dashboard summary is mounted at /dashboard/summary via analytics router
  // (GET /analytics/dashboard/summary) — but spec requires GET /dashboard/summary
  // So we also mount it at the top level:
  const { cacheMiddleware } = require('./api/middleware/cacheMiddleware');
  const { getDashboard } = require('./services/analyticsService');

  app.get('/dashboard/summary', cacheMiddleware('dashboard:summary', 60), async (req, res) => {
    try {
      const metrics = await getDashboard();
      return res.status(200).json({ metrics });
    } catch (err) {
      console.error('[GET /dashboard/summary] Error:', err.message);
      return res.status(500).json({ error: 'Internal Server Error' });
    }
  });

  // ── 404 Handler ─────────────────────────────────────────────────────────────
  app.use((req, res) => {
    res.status(404).json({ error: 'Not Found', path: req.originalUrl });
  });

  // ── Global Error Handler ────────────────────────────────────────────────────
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    console.error('[App] Unhandled error:', err.message);
    res.status(500).json({ error: 'Internal Server Error' });
  });

  return app;
}

module.exports = { createApp };
