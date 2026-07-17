'use strict';

const express = require('express');
const { validateAnalyticsQuery } = require('../../utils/validators');
const { getAnalytics, getDashboard } = require('../../services/analyticsService');
const { cacheMiddleware } = require('../middleware/cacheMiddleware');

const router = express.Router();

/**
 * GET /analytics
 * Returns aggregated event data over a time range with intelligent query routing.
 *
 * Query Parameters:
 *   - start_date (ISO 8601, required)
 *   - end_date   (ISO 8601, required)
 *   - interval   ('hour' | 'day', required)
 *   - event_type (string, optional)
 */
router.get('/', async (req, res) => {
  try {
    const { valid, errors } = validateAnalyticsQuery(req.query);
    if (!valid) {
      return res.status(400).json({
        error: 'Bad Request',
        messages: errors,
      });
    }

    const { start_date, end_date, interval, event_type } = req.query;
    const data = await getAnalytics({ start_date, end_date, interval, event_type });

    return res.status(200).json(data);
  } catch (err) {
    console.error('[GET /analytics] Error:', err.message);
    return res.status(500).json({
      error: 'Internal Server Error',
      message: 'Failed to retrieve analytics data.',
    });
  }
});

/**
 * GET /dashboard/summary
 * Returns high-level metrics for the last 24 hours, grouped by event_type.
 * Cached in Redis for 60 seconds.
 */
router.get(
  '/dashboard/summary',
  cacheMiddleware('dashboard:summary', 60),
  async (req, res) => {
    try {
      const metrics = await getDashboard();
      return res.status(200).json({ metrics });
    } catch (err) {
      console.error('[GET /dashboard/summary] Error:', err.message);
      return res.status(500).json({
        error: 'Internal Server Error',
        message: 'Failed to retrieve dashboard summary.',
      });
    }
  }
);

module.exports = router;
