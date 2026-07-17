'use strict';

const { queryRawEvents } = require('../models/eventModel');
const { queryHourlyStats, queryDailyStats, getDashboardSummary } = require('../models/statsModel');

/**
 * Intelligent query routing for GET /analytics.
 *
 * Strategy:
 * - For "day" interval: query daily_stats. If any portion of the range
 *   is within the current incomplete day, also query raw events and merge.
 * - For "hour" interval: query hourly_stats. If any portion falls within
 *   the current incomplete hour, also query raw events and merge.
 *
 * @param {object} params
 * @param {string} params.start_date - ISO 8601
 * @param {string} params.end_date   - ISO 8601
 * @param {string} params.interval   - 'hour' | 'day'
 * @param {string} [params.event_type]
 * @returns {Promise<Array<{bucket: string, event_type: string, count: number}>>}
 */
async function getAnalytics({ start_date, end_date, interval, event_type }) {
  const startDate = new Date(start_date);
  const endDate = new Date(end_date);
  const now = new Date(Date.now());

  let results = [];

  if (interval === 'hour') {
    // Boundary of last complete hour (UTC-aligned)
    const lastCompleteHour = new Date(now);
    lastCompleteHour.setUTCMinutes(0, 0, 0);

    if (endDate <= lastCompleteHour) {
      // Entirely historical — use hourly_stats only
      results = await queryHourlyStats(startDate, endDate, event_type);
    } else if (startDate >= lastCompleteHour) {
      // Entirely in the current (incomplete) hour — use raw_events
      results = await queryRawEvents(startDate, endDate, event_type);
    } else {
      // Spans the boundary — query both and merge
      const [historical, realtime] = await Promise.all([
        queryHourlyStats(startDate, lastCompleteHour, event_type),
        queryRawEvents(lastCompleteHour, endDate, event_type),
      ]);
      results = mergeResults([...historical, ...realtime]);
    }
  } else {
    // Day interval
    const todayStart = new Date(now);
    todayStart.setUTCHours(0, 0, 0, 0);

    if (endDate <= todayStart) {
      // Entirely historical — use daily_stats
      results = await queryDailyStats(startDate, endDate, event_type);
    } else if (startDate >= todayStart) {
      // Today only — fall back to hourly_stats (aggregated from hourly)
      results = await queryHourlyStats(startDate, endDate, event_type);
      results = aggregateToDay(results);
    } else {
      // Spans boundary — query both
      const [historical, realtime] = await Promise.all([
        queryDailyStats(startDate, todayStart, event_type),
        queryHourlyStats(todayStart, endDate, event_type),
      ]);
      const realtimeDay = aggregateToDay(realtime);
      results = mergeResults([...historical, ...realtimeDay]);
    }
  }

  return formatResults(results);
}

/**
 * Aggregates hourly rows into daily buckets in memory.
 * @param {Array} hourlyRows
 * @returns {Array}
 */
function aggregateToDay(hourlyRows) {
  const map = new Map();
  for (const row of hourlyRows) {
    const day = new Date(row.bucket);
    day.setUTCHours(0, 0, 0, 0);
    const key = `${day.toISOString()}::${row.event_type}`;
    if (!map.has(key)) {
      map.set(key, { bucket: day.toISOString(), event_type: row.event_type, count: 0 });
    }
    map.get(key).count += parseInt(row.count, 10);
  }
  return Array.from(map.values());
}

/**
 * Merges result rows, summing counts for duplicate bucket+event_type combos.
 * @param {Array} rows
 * @returns {Array}
 */
function mergeResults(rows) {
  const map = new Map();
  for (const row of rows) {
    const bucket = new Date(row.bucket).toISOString();
    const key = `${bucket}::${row.event_type}`;
    if (!map.has(key)) {
      map.set(key, { bucket, event_type: row.event_type, count: 0 });
    }
    map.get(key).count += parseInt(row.count, 10);
  }
  return Array.from(map.values()).sort(
    (a, b) => new Date(a.bucket) - new Date(b.bucket)
  );
}

/**
 * Ensures count is always a number and bucket is ISO string.
 * @param {Array} rows
 * @returns {Array}
 */
function formatResults(rows) {
  return rows.map((row) => ({
    bucket: new Date(row.bucket).toISOString(),
    event_type: row.event_type,
    count: parseInt(row.count, 10),
  }));
}

/**
 * Gets the dashboard summary (last 24h counts per event type).
 * @returns {Promise<Array<{event_type: string, last_24h_count: number}>>}
 */
async function getDashboard() {
  return getDashboardSummary();
}

module.exports = { getAnalytics, getDashboard, mergeResults, aggregateToDay };
