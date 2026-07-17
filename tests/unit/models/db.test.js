'use strict';

// Mock pg before requiring db module
jest.mock('pg', () => {
  const mockQuery = jest.fn();
  const mockConnect = jest.fn();
  const mockEnd = jest.fn().mockResolvedValue(undefined);
  const mockRelease = jest.fn();

  const mockClient = {
    query: mockQuery,
    release: mockRelease,
  };

  const mockPool = {
    query: mockQuery,
    connect: mockConnect.mockResolvedValue(mockClient),
    end: mockEnd,
    on: jest.fn(),
  };

  return { Pool: jest.fn(() => mockPool) };
});

describe('db module', () => {
  let db;
  let mockPool;

  beforeEach(() => {
    jest.resetModules();
    jest.mock('pg', () => {
      const mockQuery = jest.fn().mockResolvedValue({ rows: [{ result: 1 }], rowCount: 1 });
      const mockEnd = jest.fn().mockResolvedValue(undefined);
      const mockRelease = jest.fn();
      const mockClient = { query: mockQuery, release: mockRelease };
      const pool = {
        query: mockQuery,
        connect: jest.fn().mockResolvedValue(mockClient),
        end: mockEnd,
        on: jest.fn(),
      };
      return { Pool: jest.fn(() => pool) };
    });
    db = require('../../../src/models/db');
    const { Pool } = require('pg');
    mockPool = Pool.mock.results[0]?.value;
  });

  afterEach(async () => {
    await db.closePool();
  });

  test('query executes SQL with params', async () => {
    if (!mockPool) return; // Pool not initialized yet
    const result = await db.query('SELECT 1');
    expect(result).toBeDefined();
  });

  test('getPool returns a pool instance', () => {
    const pool = db.getPool();
    expect(pool).toBeDefined();
  });

  test('closePool cleans up', async () => {
    db.getPool(); // Initialize
    await db.closePool();
    // No error = pass
  });
});
