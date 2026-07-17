'use strict';

// Mock redis before importing cache
jest.mock('../../../src/utils/redis', () => {
  const mockRedis = {
    get: jest.fn(),
    setex: jest.fn().mockResolvedValue('OK'),
    del: jest.fn().mockResolvedValue(1),
  };
  return { getRedisClient: jest.fn(() => mockRedis), closeRedis: jest.fn() };
});

const { getRedisClient } = require('../../../src/utils/redis');
const { cacheGet, cacheSet, cacheDel, buildCacheKey } = require('../../../src/utils/cache');

let mockRedis;
beforeEach(() => {
  jest.clearAllMocks();
  mockRedis = getRedisClient();
});

describe('cacheGet', () => {
  test('returns parsed JSON on cache hit', async () => {
    mockRedis.get.mockResolvedValue(JSON.stringify({ foo: 'bar' }));
    const result = await cacheGet('test-key');
    expect(result).toEqual({ foo: 'bar' });
  });

  test('returns null on cache miss', async () => {
    mockRedis.get.mockResolvedValue(null);
    const result = await cacheGet('missing-key');
    expect(result).toBeNull();
  });

  test('returns raw string if not valid JSON', async () => {
    mockRedis.get.mockResolvedValue('plain-string');
    const result = await cacheGet('key');
    expect(result).toBe('plain-string');
  });
});

describe('cacheSet', () => {
  test('sets value with TTL', async () => {
    await cacheSet('my-key', { data: 1 }, 30);
    expect(mockRedis.setex).toHaveBeenCalledWith('my-key', 30, JSON.stringify({ data: 1 }));
  });

  test('uses default TTL from config when not specified', async () => {
    await cacheSet('my-key', { data: 2 });
    expect(mockRedis.setex).toHaveBeenCalledWith('my-key', expect.any(Number), expect.any(String));
  });
});

describe('cacheDel', () => {
  test('deletes a key', async () => {
    await cacheDel('del-key');
    expect(mockRedis.del).toHaveBeenCalledWith('del-key');
  });
});

describe('buildCacheKey', () => {
  test('builds deterministic cache key from params', () => {
    const key1 = buildCacheKey('dashboard', { end: '2023-10-02', start: '2023-10-01' });
    const key2 = buildCacheKey('dashboard', { start: '2023-10-01', end: '2023-10-02' });
    // Should be identical regardless of object key order
    expect(key1).toBe(key2);
    expect(key1).toContain('cache:dashboard');
  });

  test('includes all params in the key', () => {
    const key = buildCacheKey('analytics', { interval: 'hour', event_type: 'pageview' });
    expect(key).toContain('interval:hour');
    expect(key).toContain('event_type:pageview');
  });
});
