'use strict';

const express = require('express');
const { validateEventPayload } = require('../../utils/validators');
const { ingestEvent } = require('../../services/eventService');
const { rateLimitMiddleware } = require('../middleware/rateLimitMiddleware');

const router = express.Router();

/**
 * POST /events
 * Ingests a single event into the time-series store.
 */
router.post('/', rateLimitMiddleware, async (req, res) => {
  try {
    const { valid, errors } = validateEventPayload(req.body);
    if (!valid) {
      return res.status(400).json({
        error: 'Bad Request',
        messages: errors,
      });
    }

    const { event_type, timestamp, metadata = {} } = req.body;
    const stored = await ingestEvent({ event_type, timestamp, metadata });

    return res.status(201).json({
      id: stored.id,
      event_type: stored.event_type,
      timestamp: stored.timestamp,
      metadata: stored.metadata,
    });
  } catch (err) {
    console.error('[POST /events] Error:', err.message);
    return res.status(500).json({
      error: 'Internal Server Error',
      message: 'Failed to store event. Please try again.',
    });
  }
});

module.exports = router;
