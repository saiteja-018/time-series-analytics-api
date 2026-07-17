'use strict';

const { cacheGet, cacheSet, buildCacheKey } = require('../../utils/cache');

/**
 * Creates a cache middleware factory.
 *
 * Usage:
 *   router.get('/dashboard/summary', cacheMiddleware('dashboard', 60), handler)
 *
 * @param {string} prefix    - Cache key prefix
 * @param {number} [ttl]     - Override TTL in seconds
 * @returns {Function} Express middleware
 */
function cacheMiddleware(prefix, ttl) {
  return async function (req, res, next) {
    const key = buildCacheKey(prefix, req.query);

    try {
      const cached = await cacheGet(key);
      if (cached !== null) {
        // Cache HIT — return immediately with header for observability
        res.setHeader('X-Cache', 'HIT');
        return res.status(200).json(cached);
      }
    } catch (err) {
      console.error('[Cache] Get error, bypassing cache:', err.message);
      return next();
    }

    // Cache MISS — intercept res.json to store the response
    res.setHeader('X-Cache', 'MISS');
    const originalJson = res.json.bind(res);

    res.json = function (data) {
      // Only cache successful responses
      if (res.statusCode >= 200 && res.statusCode < 300) {
        cacheSet(key, data, ttl).catch((err) =>
          console.error('[Cache] Set error:', err.message)
        );
      }
      return originalJson(data);
    };

    next();
  };
}

module.exports = { cacheMiddleware };
