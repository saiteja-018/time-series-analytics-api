'use strict';

const { Pool } = require('pg');
const config = require('../config');

let pool;

/**
 * Returns the singleton pg Pool instance.
 * Creates it on first call.
 */
function getPool() {
  if (!pool) {
    pool = new Pool({
      host: config.db.host,
      port: config.db.port,
      user: config.db.user,
      password: config.db.password,
      database: config.db.database,
      min: config.db.min,
      max: config.db.max,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    });

    pool.on('error', (err) => {
      console.error('[DB] Unexpected pool error:', err.message);
    });
  }
  return pool;
}

/**
 * Executes a query using the shared pool.
 * @param {string} text - SQL query text
 * @param {Array} [params] - Query parameters
 * @returns {Promise<import('pg').QueryResult>}
 */
async function query(text, params) {
  const pool = getPool();
  const start = Date.now();
  const res = await pool.query(text, params);
  const duration = Date.now() - start;
  if (config.env === 'development') {
    console.debug(`[DB] query executed in ${duration}ms: ${text.slice(0, 80)}`);
  }
  return res;
}

/**
 * Acquires a client from the pool for transactional use.
 * @returns {Promise<import('pg').PoolClient>}
 */
async function getClient() {
  return getPool().connect();
}

/**
 * Cleanly closes the pool (used for graceful shutdown / tests).
 */
async function closePool() {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

module.exports = { query, getClient, closePool, getPool };
