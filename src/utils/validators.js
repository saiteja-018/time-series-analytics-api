'use strict';

/**
 * Validates that a string is a valid ISO 8601 timestamp.
 * Accepts: "2023-10-01T14:30:00Z", "2023-10-01T14:30:00.000Z",
 *          "2023-10-01T14:30:00+05:30", etc.
 * @param {string} timestamp
 * @returns {boolean}
 */
function isValidIso8601(timestamp) {
  if (typeof timestamp !== 'string') return false;
  // ISO 8601 regex: date + time + optional fraction + timezone (Z or ±HH:MM)
  const iso8601Regex =
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
  if (!iso8601Regex.test(timestamp)) return false;

  const date = new Date(timestamp);
  return !isNaN(date.getTime());
}

/**
 * Validates the POST /events request payload.
 * @param {object} body
 * @returns {{ valid: boolean, errors: string[] }}
 */
function validateEventPayload(body) {
  const errors = [];

  if (!body || typeof body !== 'object') {
    return { valid: false, errors: ['Request body must be a JSON object'] };
  }

  if (!body.event_type || typeof body.event_type !== 'string') {
    errors.push('event_type is required and must be a string');
  } else if (body.event_type.trim().length === 0) {
    errors.push('event_type cannot be empty');
  } else if (body.event_type.length > 50) {
    errors.push('event_type must be 50 characters or fewer');
  }

  if (body.timestamp !== undefined && body.timestamp !== null) {
    if (!isValidIso8601(body.timestamp)) {
      errors.push('timestamp must be a valid ISO 8601 string (e.g., 2023-10-01T14:30:00Z)');
    }
  }

  if (
    body.metadata !== undefined &&
    body.metadata !== null &&
    typeof body.metadata !== 'object'
  ) {
    errors.push('metadata must be a JSON object if provided');
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Validates GET /analytics query parameters.
 * @param {object} query
 * @returns {{ valid: boolean, errors: string[] }}
 */
function validateAnalyticsQuery(query) {
  const errors = [];

  if (!query.start_date) {
    errors.push('start_date is required');
  } else if (!isValidIso8601(query.start_date)) {
    errors.push('start_date must be a valid ISO 8601 string');
  }

  if (!query.end_date) {
    errors.push('end_date is required');
  } else if (!isValidIso8601(query.end_date)) {
    errors.push('end_date must be a valid ISO 8601 string');
  }

  if (!query.interval) {
    errors.push('interval is required');
  } else if (!['hour', 'day'].includes(query.interval)) {
    errors.push('interval must be "hour" or "day"');
  }

  if (
    query.start_date &&
    query.end_date &&
    isValidIso8601(query.start_date) &&
    isValidIso8601(query.end_date)
  ) {
    if (new Date(query.start_date) >= new Date(query.end_date)) {
      errors.push('start_date must be before end_date');
    }
  }

  return { valid: errors.length === 0, errors };
}

module.exports = { isValidIso8601, validateEventPayload, validateAnalyticsQuery };
