'use strict';

const { aggregateHourFromRaw } = require('../models/statsModel');

/**
 * Hourly Aggregation Worker
 *
 * Idempotently rolls up raw_events into hourly_stats for all complete hours
 * between the given start time and now - 1 hour.
 *
 * Uses INSERT ... ON CONFLICT DO UPDATE (UPSERT) so re-running is safe.
 *
 * @param {Date} [fromTime] - Start of range to aggregate (defaults to 24h ago)
 * @param {Date} [toTime]   - End of range (defaults to the last complete hour)
 * @returns {Promise<{processedHours: number}>}
 */
async function runHourlyAggregation(fromTime, toTime) {
  const now = toTime || new Date();

  // Last complete hour boundary
  const lastCompleteHour = new Date(now);
  lastCompleteHour.setUTCMinutes(0, 0, 0);

  // Default: process the last 24 complete hours
  const start = fromTime || new Date(lastCompleteHour.getTime() - 24 * 60 * 60 * 1000);

  if (start >= lastCompleteHour) {
    console.log('[HourlyWorker] No complete hours to aggregate yet.');
    return { processedHours: 0 };
  }

  console.log(`[HourlyWorker] Aggregating from ${start.toISOString()} to ${lastCompleteHour.toISOString()}`);

  const hourMs = 60 * 60 * 1000;
  let current = new Date(start);
  // Align to the start of the hour (UTC)
  current.setUTCMinutes(0, 0, 0);

  let processedHours = 0;

  while (current < lastCompleteHour) {
    const hourStart = new Date(current);
    const hourEnd = new Date(current.getTime() + hourMs);

    try {
      await aggregateHourFromRaw(hourStart, hourEnd);
      processedHours++;
    } catch (err) {
      console.error(`[HourlyWorker] Failed to aggregate hour ${hourStart.toISOString()}:`, err.message);
      // Continue to next hour even if one fails
    }

    current = new Date(current.getTime() + hourMs);
  }

  console.log(`[HourlyWorker] Completed. Processed ${processedHours} hour(s).`);
  return { processedHours };
}

module.exports = { runHourlyAggregation };
