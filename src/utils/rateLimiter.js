'use strict';

const { v4: uuidv4 } = require('uuid');
const { getRedisClient } = require('./redis');
const config = require('../config');

const RATE_LIMIT_MAX = config.rateLimit.max;
const RATE_LIMIT_WINDOW_MS = config.rateLimit.windowMs;

/**
 * Checks whether an IP address has exceeded the sliding-window rate limit.
 *
 * Algorithm (Redis ZSET-based Sliding Window):
 * 1. Remove all requests outside the 60-second window (ZREMRANGEBYSCORE)
 * 2. Add the current request with score = current timestamp (ZADD)
 * 3. Count remaining requests in the window (ZCARD)
 * 4. Set TTL so the key auto-expires for inactive IPs (EXPIRE)
 *
 * @param {string} ipAddress - Client IP address
 * @param {object} [redisClient] - Optional Redis client (for testing)
 * @returns {Promise<{allowed: boolean, count: number, remaining: number}>}
 */
async function checkRateLimit(ipAddress, redisClient) {
  const redis = redisClient || getRedisClient();
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;
  const key = `rate_limit:${ipAddress}`;
  const requestId = `${now}-${uuidv4()}`;

  // Execute atomically via pipeline
  const pipeline = redis.pipeline();
  pipeline.zremrangebyscore(key, 0, windowStart);
  pipeline.zadd(key, now, requestId);
  pipeline.zcard(key);
  pipeline.expire(key, Math.ceil(RATE_LIMIT_WINDOW_MS / 1000));

  const results = await pipeline.exec();

  // results[i] is [error, value]
  const count = results[2][1]; // ZCARD result
  const allowed = count <= RATE_LIMIT_MAX;
  const remaining = Math.max(0, RATE_LIMIT_MAX - count);

  return { allowed, count, remaining };
}

module.exports = { checkRateLimit };
