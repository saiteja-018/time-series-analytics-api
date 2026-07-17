'use strict';

const { deleteOldEvents } = require('../models/eventModel');
const config = require('../config');

/**
 * Data Retention Worker
 *
 * Deletes raw_events older than DATA_RETENTION_DAYS (default: 30 days).
 * Does NOT touch hourly_stats or daily_stats — aggregated data is kept forever.
 *
 * Safe to run multiple times (idempotent DELETE).
 *
 * @param {number} [retentionDays] - Override retention period in days
 * @returns {Promise<{deletedCount: number, cutoffDate: string}>}
 */
async function runDataRetention(retentionDays) {
  const days = retentionDays !== undefined ? retentionDays : config.retention.days;
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - days);

  console.log(`[RetentionWorker] Deleting raw_events older than ${cutoffDate.toISOString()} (${days} days)`);

  try {
    const deletedCount = await deleteOldEvents(cutoffDate);
    console.log(`[RetentionWorker] Deleted ${deletedCount} raw event(s).`);
    return { deletedCount, cutoffDate: cutoffDate.toISOString() };
  } catch (err) {
    console.error('[RetentionWorker] Error during deletion:', err.message);
    throw err;
  }
}

module.exports = { runDataRetention };
