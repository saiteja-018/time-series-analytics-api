'use strict';

const db = require('./db');

/**
 * Inserts a new raw event into the database.
 * @param {object} event
 * @param {string} event.event_type
 * @param {string} event.timestamp  - ISO 8601 string
 * @param {object} event.metadata
 * @returns {Promise<object>} Inserted row
 */
async function insertEvent({ event_type, timestamp, metadata = {} }) {
  const res = await db.query(
    `INSERT INTO raw_events (event_type, timestamp, metadata)
     VALUES ($1, $2, $3)
     RETURNING id, event_type, timestamp, metadata`,
    [event_type, timestamp, JSON.stringify(metadata)]
  );
  return res.rows[0];
}

/**
 * Queries raw events within a time range, optionally filtered by event_type.
 * @param {string} startDate - ISO 8601
 * @param {string} endDate   - ISO 8601
 * @param {string} [eventType]
 * @returns {Promise<Array>}
 */
async function queryRawEvents(startDate, endDate, eventType) {
  const params = [startDate, endDate];
  let sql = `
    SELECT
      date_trunc('hour', timestamp) AS bucket,
      event_type,
      COUNT(*) AS count
    FROM raw_events
    WHERE timestamp >= $1 AND timestamp < $2
  `;

  if (eventType) {
    params.push(eventType);
    sql += ` AND event_type = $${params.length}`;
  }

  sql += ' GROUP BY 1, 2 ORDER BY 1 ASC';

  const res = await db.query(sql, params);
  return res.rows;
}

/**
 * Deletes raw events older than the given cutoff date.
 * @param {Date} cutoffDate
 * @returns {Promise<number>} Number of deleted rows
 */
async function deleteOldEvents(cutoffDate) {
  const res = await db.query(
    `DELETE FROM raw_events WHERE timestamp < $1`,
    [cutoffDate]
  );
  return res.rowCount;
}

/**
 * Gets count of raw events for validation/testing.
 * @returns {Promise<number>}
 */
async function countRawEvents() {
  const res = await db.query('SELECT COUNT(*) AS count FROM raw_events');
  return parseInt(res.rows[0].count, 10);
}

/**
 * Queries raw events for a specific hour window (used by hourly rollup worker).
 * @param {Date} hourStart
 * @param {Date} hourEnd
 * @returns {Promise<Array<{event_type: string, count: number}>>}
 */
async function getRawEventAggregatesForHour(hourStart, hourEnd) {
  const res = await db.query(
    `SELECT event_type, COUNT(*) AS count
     FROM raw_events
     WHERE timestamp >= $1 AND timestamp < $2
     GROUP BY event_type`,
    [hourStart, hourEnd]
  );
  return res.rows;
}

module.exports = {
  insertEvent,
  queryRawEvents,
  deleteOldEvents,
  countRawEvents,
  getRawEventAggregatesForHour,
};
