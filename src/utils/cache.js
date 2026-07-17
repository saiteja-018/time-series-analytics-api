'use strict';

const { getRedisClient } = require('./redis');

/**
 * Gets a cached value by key.
 * @param {string} key
 * @returns {Promise<any|null>} Parsed JSON value or null on cache miss
 */
async function cacheGet(key) {
  const redis = getRedisClient();
  const value = await redis.get(key);
  if (value === null) return null;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

/**
 * Sets a cache value with TTL.
 * @param {string} key
 * @param {any} value - Will be JSON-stringified
 * @param {number} [ttlSeconds] - Defaults to CACHE_TTL_SECONDS from config
 */
async function cacheSet(key, value, ttlSeconds) {
  const redis = getRedisClient();
  const config = require('../config');
  const ttl = ttlSeconds || config.cache.ttlSeconds;
  await redis.setex(key, ttl, JSON.stringify(value));
}

/**
 * Deletes a cache key.
 * @param {string} key
 */
async function cacheDel(key) {
  const redis = getRedisClient();
  await redis.del(key);
}

/**
 * Generates a deterministic cache key from query parameters.
 * @param {string} prefix
 * @param {object} params
 * @returns {string}
 */
function buildCacheKey(prefix, params) {
  const sorted = Object.keys(params)
    .sort()
    .map((k) => `${k}:${params[k] || ''}`)
    .join(':');
  return `cache:${prefix}:${sorted}`;
}

module.exports = { cacheGet, cacheSet, cacheDel, buildCacheKey };
