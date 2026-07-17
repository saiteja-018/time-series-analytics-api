'use strict';

const { insertEvent } = require('../models/eventModel');

/**
 * Ingests a new event into the system.
 *
 * @param {object} payload
 * @param {string} payload.event_type
 * @param {string} [payload.timestamp] - ISO 8601; defaults to NOW() if omitted
 * @param {object} [payload.metadata]
 * @returns {Promise<object>} The stored event record
 */
async function ingestEvent({ event_type, timestamp, metadata = {} }) {
  const eventTimestamp = timestamp || new Date().toISOString();
  const stored = await insertEvent({
    event_type: event_type.trim(),
    timestamp: eventTimestamp,
    metadata,
  });
  return stored;
}

module.exports = { ingestEvent };
