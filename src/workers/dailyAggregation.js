'use strict';

const { aggregateDayFromHourly } = require('../models/statsModel');

/**
 * Daily Aggregation Worker
 *
 * Rolls up hourly_stats into daily_stats for complete past days.
 * Chains from hourly data rather than re-scanning raw_events,
 * keeping compute cost low.
 *
 * Uses INSERT ... ON CONFLICT DO UPDATE (UPSERT) — fully idempotent.
 *
 * @param {Date} [fromDate] - Start date (defaults to 7 days ago)
 * @param {Date} [toDate]   - End date (defaults to yesterday midnight UTC)
 * @returns {Promise<{processedDays: number}>}
 */
async function runDailyAggregation(fromDate, toDate) {
  const now = toDate || new Date();

  // Midnight UTC today
  const todayStart = new Date(now);
  todayStart.setUTCHours(0, 0, 0, 0);

  // Default: process last 7 complete days
  const start = fromDate || new Date(todayStart.getTime() - 7 * 24 * 60 * 60 * 1000);
  const startAligned = new Date(start);
  startAligned.setUTCHours(0, 0, 0, 0);

  if (startAligned >= todayStart) {
    console.log('[DailyWorker] No complete days to aggregate yet.');
    return { processedDays: 0 };
  }

  console.log(`[DailyWorker] Aggregating from ${startAligned.toISOString()} to ${todayStart.toISOString()}`);

  const dayMs = 24 * 60 * 60 * 1000;
  let current = new Date(startAligned);
  let processedDays = 0;

  while (current < todayStart) {
    const dayStart = new Date(current);
    const dayEnd = new Date(current.getTime() + dayMs);

    try {
      await aggregateDayFromHourly(dayStart, dayEnd);
      processedDays++;
    } catch (err) {
      console.error(`[DailyWorker] Failed to aggregate day ${dayStart.toISOString()}:`, err.message);
    }

    current = new Date(current.getTime() + dayMs);
  }

  console.log(`[DailyWorker] Completed. Processed ${processedDays} day(s).`);
  return { processedDays };
}

module.exports = { runDailyAggregation };
