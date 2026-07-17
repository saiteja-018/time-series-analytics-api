'use strict';

const { checkRateLimit } = require('../../utils/rateLimiter');

/**
 * Express middleware that enforces the sliding-window rate limit.
 * Uses the client's real IP (supports X-Forwarded-For for reverse proxies).
 */
async function rateLimitMiddleware(req, res, next) {
  const ip =
    req.headers['x-forwarded-for']?.split(',')[0]?.trim() ||
    req.socket?.remoteAddress ||
    'unknown';

  try {
    const { allowed, remaining, count } = await checkRateLimit(ip);

    // Always set informational headers
    res.setHeader('X-RateLimit-Limit', String(require('../../config').rateLimit.max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (!allowed) {
      res.setHeader('Retry-After', '60');
      return res.status(429).json({
        error: 'Too Many Requests',
        message: `Rate limit exceeded. You have sent ${count} requests in the last 60 seconds. Limit is 200.`,
        retry_after_seconds: 60,
      });
    }

    next();
  } catch (err) {
    // If Redis is unavailable, fail open (don't block legitimate traffic)
    console.error('[RateLimit] Redis error, failing open:', err.message);
    next();
  }
}

module.exports = { rateLimitMiddleware };
