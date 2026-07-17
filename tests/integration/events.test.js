'use strict';

// ── Mock external dependencies before requiring app ──────────────────────────
jest.mock('../../src/models/eventModel');
jest.mock('../../src/utils/rateLimiter');
jest.mock('../../src/utils/redis', () => ({
  getRedisClient: jest.fn(() => ({
    pipeline: jest.fn(),
    get: jest.fn(),
    setex: jest.fn(),
    del: jest.fn(),
    quit: jest.fn().mockResolvedValue('OK'),
    ping: jest.fn().mockResolvedValue('PONG'),
  })),
  closeRedis: jest.fn(),
}));

const request = require('supertest');
const { createApp } = require('../../src/app');
const { insertEvent } = require('../../src/models/eventModel');
const { checkRateLimit } = require('../../src/utils/rateLimiter');

const app = createApp();

beforeEach(() => {
  jest.clearAllMocks();
  // Default: rate limit allows requests
  checkRateLimit.mockResolvedValue({ allowed: true, count: 1, remaining: 199 });
});

describe('POST /events', () => {
  test('returns 201 with valid payload', async () => {
    insertEvent.mockResolvedValue({
      id: '123e4567-e89b-12d3-a456-426614174000',
      event_type: 'pageview',
      timestamp: '2023-10-01T14:30:00.000Z',
      metadata: { url: '/home' },
    });

    const res = await request(app)
      .post('/events')
      .send({
        event_type: 'pageview',
        timestamp: '2023-10-01T14:30:00Z',
        metadata: { url: '/home', user_id: '123' },
      });

    expect(res.status).toBe(201);
    expect(res.body.event_type).toBe('pageview');
    expect(res.body.id).toBeDefined();
  });

  test('returns 201 without timestamp (uses server time)', async () => {
    insertEvent.mockResolvedValue({
      id: 'abc',
      event_type: 'click',
      timestamp: new Date().toISOString(),
      metadata: {},
    });

    const res = await request(app)
      .post('/events')
      .send({ event_type: 'click' });

    expect(res.status).toBe(201);
    expect(insertEvent).toHaveBeenCalledWith(
      expect.objectContaining({ event_type: 'click' })
    );
    // Timestamp should have been set
    const call = insertEvent.mock.calls[0][0];
    expect(call.timestamp).toBeDefined();
  });

  test('returns 400 when event_type is missing', async () => {
    const res = await request(app)
      .post('/events')
      .send({ timestamp: '2023-10-01T14:30:00Z' });

    expect(res.status).toBe(400);
    expect(res.body.messages).toContainEqual(expect.stringContaining('event_type'));
  });

  test('returns 400 when timestamp is invalid ISO 8601', async () => {
    const res = await request(app)
      .post('/events')
      .send({ event_type: 'click', timestamp: 'not-a-date' });

    expect(res.status).toBe(400);
    expect(res.body.messages).toContainEqual(expect.stringContaining('ISO 8601'));
  });

  test('returns 429 when rate limit is exceeded', async () => {
    checkRateLimit.mockResolvedValue({ allowed: false, count: 201, remaining: 0 });

    const res = await request(app)
      .post('/events')
      .send({ event_type: 'pageview' });

    expect(res.status).toBe(429);
    expect(res.body.error).toBe('Too Many Requests');
    expect(res.headers['retry-after']).toBe('60');
  });

  test('returns 400 for empty body', async () => {
    const res = await request(app).post('/events').send({});
    expect(res.status).toBe(400);
  });

  test('returns 201 with empty metadata', async () => {
    insertEvent.mockResolvedValue({
      id: 'xyz',
      event_type: 'signup',
      timestamp: '2023-10-01T14:30:00.000Z',
      metadata: {},
    });

    const res = await request(app)
      .post('/events')
      .send({ event_type: 'signup' });

    expect(res.status).toBe(201);
  });

  test('rate limit headers are set on successful request', async () => {
    insertEvent.mockResolvedValue({
      id: 'abc',
      event_type: 'pageview',
      timestamp: new Date().toISOString(),
      metadata: {},
    });

    const res = await request(app)
      .post('/events')
      .send({ event_type: 'pageview' });

    expect(res.headers['x-ratelimit-limit']).toBeDefined();
    expect(res.headers['x-ratelimit-remaining']).toBeDefined();
  });
});

describe('GET /health', () => {
  test('returns 200 with status ok', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.timestamp).toBeDefined();
  });
});
