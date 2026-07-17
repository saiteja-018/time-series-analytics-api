'use strict';

const db = require('./db');

// ── Hourly Stats ──────────────────────────────────────────────────────────────

/**
 * Upserts a batch of hourly aggregation rows.
 * Idempotent: re-running for the same bucket_time + event_type overwrites.
 * @param {Array<{bucket_time: Date, event_type: string, event_count: number}>} rows
 */
async function upsertHourlyStats(rows) {
  if (!rows || rows.length === 0) return;

  // Build parameterized UPSERT for all rows in one statement
  const client = await db.getClient();
  try {
    await client.query('BEGIN');
    for (const row of rows) {
      await client.query(
        `INSERT INTO hourly_stats (bucket_time, event_type, event_count)
         VALUES ($1, $2, $3)
         ON CONFLICT (bucket_time, event_type)
         DO UPDATE SET event_count = EXCLUDED.event_count`,
        [row.bucket_time, row.event_type, row.event_count]
      );
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Runs the full hourly aggregation UPSERT for a specific hour window directly
 * from raw_events. More efficient for large windows.
 * @param {Date} hourStart
 * @param {Date} hourEnd
 */
async function aggregateHourFromRaw(hourStart, hourEnd) {
  await db.query(
    `INSERT INTO hourly_stats (bucket_time, event_type, event_count)
     SELECT
       date_trunc('hour', timestamp) AS bucket_time,
       event_type,
       COUNT(*) AS event_count
     FROM raw_events
     WHERE timestamp >= $1 AND timestamp < $2
     GROUP BY 1, 2
     ON CONFLICT (bucket_time, event_type)
     DO UPDATE SET event_count = EXCLUDED.event_count`,
    [hourStart, hourEnd]
  );
}

/**
 * Queries hourly stats within a time range.
 * @param {string} startDate
 * @param {string} endDate
 * @param {string} [eventType]
 * @returns {Promise<Array>}
 */
async function queryHourlyStats(startDate, endDate, eventType) {
  const params = [startDate, endDate];
  let sql = `
    SELECT
      bucket_time AS bucket,
      event_type,
      event_count AS count
    FROM hourly_stats
    WHERE bucket_time >= $1 AND bucket_time < $2
  `;

  if (eventType) {
    params.push(eventType);
    sql += ` AND event_type = $${params.length}`;
  }

  sql += ' ORDER BY bucket_time ASC';
  const res = await db.query(sql, params);
  return res.rows;
}

// ── Daily Stats ───────────────────────────────────────────────────────────────

/**
 * Runs the daily aggregation UPSERT from hourly_stats for a specific day.
 * @param {Date} dayStart  - Start of the day (UTC midnight)
 * @param {Date} dayEnd    - Start of the next day (UTC midnight)
 */
async function aggregateDayFromHourly(dayStart, dayEnd) {
  await db.query(
    `INSERT INTO daily_stats (bucket_date, event_type, event_count)
     SELECT
       DATE(bucket_time AT TIME ZONE 'UTC') AS bucket_date,
       event_type,
       SUM(event_count) AS event_count
     FROM hourly_stats
     WHERE bucket_time >= $1 AND bucket_time < $2
     GROUP BY 1, 2
     ON CONFLICT (bucket_date, event_type)
     DO UPDATE SET event_count = EXCLUDED.event_count`,
    [dayStart, dayEnd]
  );
}

/**
 * Queries daily stats within a date range.
 * @param {string} startDate
 * @param {string} endDate
 * @param {string} [eventType]
 * @returns {Promise<Array>}
 */
async function queryDailyStats(startDate, endDate, eventType) {
  const params = [startDate, endDate];
  let sql = `
    SELECT
      bucket_date::TIMESTAMPTZ AS bucket,
      event_type,
      event_count AS count
    FROM daily_stats
    WHERE bucket_date >= $1::DATE AND bucket_date < $2::DATE
  `;

  if (eventType) {
    params.push(eventType);
    sql += ` AND event_type = $${params.length}`;
  }

  sql += ' ORDER BY bucket_date ASC';
  const res = await db.query(sql, params);
  return res.rows;
}

/**
 * Gets summary counts for the last 24 hours from hourly_stats.
 * Used by the dashboard endpoint.
 * @returns {Promise<Array<{event_type: string, last_24h_count: number}>>}
 */
async function getDashboardSummary() {
  const res = await db.query(`
    SELECT
      event_type,
      SUM(event_count) AS last_24h_count
    FROM hourly_stats
    WHERE bucket_time >= NOW() - INTERVAL '24 hours'
    GROUP BY event_type
    ORDER BY last_24h_count DESC
  `);
  return res.rows.map((r) => ({
    event_type: r.event_type,
    last_24h_count: parseInt(r.last_24h_count, 10),
  }));
}

module.exports = {
  upsertHourlyStats,
  aggregateHourFromRaw,
  queryHourlyStats,
  aggregateDayFromHourly,
  queryDailyStats,
  getDashboardSummary,
};
