'use strict';

const Redis = require('ioredis');
const config = require('../config');

let client;

/**
 * Returns the singleton Redis client.
 * Creates it on first call.
 */
function getRedisClient() {
  if (!client) {
    const options = {
      host: config.redis.host,
      port: config.redis.port,
      retryStrategy: config.redis.retryStrategy,
      enableOfflineQueue: true,
      maxRetriesPerRequest: 3,
      lazyConnect: false,
    };

    if (config.redis.password) {
      options.password = config.redis.password;
    }

    client = new Redis(options);

    client.on('connect', () => console.log('[Redis] Connected.'));
    client.on('error', (err) => console.error('[Redis] Error:', err.message));
    client.on('reconnecting', () => console.log('[Redis] Reconnecting...'));
  }
  return client;
}

/**
 * Disconnects the Redis client (used for tests / graceful shutdown).
 */
async function closeRedis() {
  if (client) {
    await client.quit();
    client = null;
  }
}

module.exports = { getRedisClient, closeRedis };
