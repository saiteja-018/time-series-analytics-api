'use strict';

// ── Mock external dependencies ────────────────────────────────────────────────
jest.mock('../../src/models/eventModel');
jest.mock('../../src/models/statsModel');
jest.mock('../../src/utils/cache', () => {
  // Keep the real buildCacheKey so cache keys are non-null in tests
  const real = jest.requireActual('../../src/utils/cache');
  return {
    ...real,
    cacheGet: jest.fn(),
    cacheSet: jest.fn().mockResolvedValue(undefined),
    cacheDel: jest.fn().mockResolvedValue(undefined),
    buildCacheKey: real.buildCacheKey,
  };
});
jest.mock('../../src/utils/redis', () => ({
  getRedisClient: jest.fn(() => ({
    get: jest.fn().mockResolvedValue(null),
    setex: jest.fn().mockResolvedValue('OK'),
    del: jest.fn().mockResolvedValue(1),
    quit: jest.fn().mockResolvedValue('OK'),
    ping: jest.fn().mockResolvedValue('PONG'),
  })),
  closeRedis: jest.fn(),
}));

const request = require('supertest');
const { createApp } = require('../../src/app');
const { queryHourlyStats, queryDailyStats, getDashboardSummary } = require('../../src/models/statsModel');
const { queryRawEvents } = require('../../src/models/eventModel');
const { cacheGet, cacheSet } = require('../../src/utils/cache');

const app = createApp();

beforeEach(() => {
  jest.clearAllMocks();
  // Default: cache miss
  cacheGet.mockResolvedValue(null);
  cacheSet.mockResolvedValue(undefined);
});

describe('GET /analytics', () => {
  test('returns 200 with aggregated hour data', async () => {
    queryHourlyStats.mockResolvedValue([
      { bucket: '2023-10-14T10:00:00Z', event_type: 'pageview', count: '1540' },
    ]);

    const res = await request(app)
      .get('/analytics')
      .query({
        start_date: '2023-10-14T10:00:00Z',
        end_date: '2023-10-14T12:00:00Z',
        interval: 'hour',
      });

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body[0]).toMatchObject({
      bucket: expect.any(String),
      event_type: 'pageview',
      count: 1540,
    });
  });

  test('returns 200 filtered by event_type', async () => {
    queryHourlyStats.mockResolvedValue([
      { bucket: '2023-10-14T10:00:00Z', event_type: 'click', count: '300' },
    ]);

    const res = await request(app)
      .get('/analytics')
      .query({
        start_date: '2023-10-14T10:00:00Z',
        end_date: '2023-10-14T12:00:00Z',
        interval: 'hour',
        event_type: 'click',
      });

    expect(res.status).toBe(200);
    expect(res.body[0].event_type).toBe('click');
    expect(queryHourlyStats).toHaveBeenCalledWith(
      expect.any(Date),
      expect.any(Date),
      'click'
    );
  });

  test('returns 400 when start_date is missing', async () => {
    const res = await request(app)
      .get('/analytics')
      .query({ end_date: '2023-10-14T12:00:00Z', interval: 'hour' });

    expect(res.status).toBe(400);
    expect(res.body.messages).toContainEqual(expect.stringContaining('start_date'));
  });

  test('returns 400 for invalid interval', async () => {
    const res = await request(app)
      .get('/analytics')
      .query({
        start_date: '2023-10-14T10:00:00Z',
        end_date: '2023-10-14T12:00:00Z',
        interval: 'week',
      });

    expect(res.status).toBe(400);
    expect(res.body.messages).toContainEqual(expect.stringContaining('interval'));
  });

  test('returns 400 when start_date >= end_date', async () => {
    const res = await request(app)
      .get('/analytics')
      .query({
        start_date: '2023-10-14T12:00:00Z',
        end_date: '2023-10-14T10:00:00Z',
        interval: 'hour',
      });

    expect(res.status).toBe(400);
  });

  test('returns empty array when no data found', async () => {
    queryHourlyStats.mockResolvedValue([]);

    const res = await request(app)
      .get('/analytics')
      .query({
        start_date: '2023-10-14T10:00:00Z',
        end_date: '2023-10-14T12:00:00Z',
        interval: 'hour',
      });

    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });
});

describe('GET /dashboard/summary', () => {
  test('returns 200 with metrics array', async () => {
    getDashboardSummary.mockResolvedValue([
      { event_type: 'pageview', last_24h_count: 45000 },
      { event_type: 'signup', last_24h_count: 120 },
    ]);

    const res = await request(app).get('/dashboard/summary');

    expect(res.status).toBe(200);
    expect(res.body.metrics).toBeDefined();
    expect(Array.isArray(res.body.metrics)).toBe(true);
    expect(res.body.metrics[0]).toMatchObject({
      event_type: 'pageview',
      last_24h_count: 45000,
    });
  });

  test('returns X-Cache: MISS on first request', async () => {
    cacheGet.mockResolvedValue(null);
    getDashboardSummary.mockResolvedValue([]);

    const res = await request(app).get('/dashboard/summary');

    expect(res.status).toBe(200);
    expect(res.headers['x-cache']).toBe('MISS');
  });

  test('returns X-Cache: HIT on cached request', async () => {
    // Simulate cache hit
    cacheGet.mockResolvedValue({ metrics: [{ event_type: 'pageview', last_24h_count: 100 }] });

    const res = await request(app).get('/dashboard/summary');

    expect(res.status).toBe(200);
    expect(res.headers['x-cache']).toBe('HIT');
    // DB should NOT be called
    expect(getDashboardSummary).not.toHaveBeenCalled();
  });

  test('caches response after DB query', async () => {
    cacheGet.mockResolvedValue(null);
    getDashboardSummary.mockResolvedValue([{ event_type: 'click', last_24h_count: 500 }]);

    await request(app).get('/dashboard/summary');

    expect(cacheSet).toHaveBeenCalledTimes(1);
    const [key, value, ttl] = cacheSet.mock.calls[0];
    expect(key).toContain('dashboard');
    expect(ttl).toBe(60);
  });

  test('returns empty metrics when no events in last 24h', async () => {
    cacheGet.mockResolvedValue(null);
    getDashboardSummary.mockResolvedValue([]);

    const res = await request(app).get('/dashboard/summary');

    expect(res.status).toBe(200);
    expect(res.body.metrics).toEqual([]);
  });
});
