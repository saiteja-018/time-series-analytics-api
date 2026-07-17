'use strict';

const { checkRateLimit } = require('../../../src/utils/rateLimiter');

/**
 * Creates a mock Redis pipeline that simulates sliding-window ZSET operations.
 */
function createMockRedis(zcard = 0) {
  const pipelineResult = [
    [null, 0],          // zremrangebyscore result
    [null, 1],          // zadd result
    [null, zcard],      // zcard result (the count we care about)
    [null, 1],          // expire result
  ];

  const pipeline = {
    zremrangebyscore: jest.fn().mockReturnThis(),
    zadd: jest.fn().mockReturnThis(),
    zcard: jest.fn().mockReturnThis(),
    expire: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue(pipelineResult),
  };

  return {
    pipeline: jest.fn().mockReturnValue(pipeline),
    _pipeline: pipeline,
    _zcard: zcard,
  };
}

describe('checkRateLimit', () => {
  test('allows request when count is below limit (200)', async () => {
    const mockRedis = createMockRedis(100);
    const result = await checkRateLimit('127.0.0.1', mockRedis);

    expect(result.allowed).toBe(true);
    expect(result.count).toBe(100);
    expect(result.remaining).toBe(100);
  });

  test('allows request when count is exactly at limit (200)', async () => {
    const mockRedis = createMockRedis(200);
    const result = await checkRateLimit('127.0.0.1', mockRedis);

    expect(result.allowed).toBe(true);
    expect(result.count).toBe(200);
    expect(result.remaining).toBe(0);
  });

  test('blocks request when count exceeds limit (201)', async () => {
    const mockRedis = createMockRedis(201);
    const result = await checkRateLimit('127.0.0.1', mockRedis);

    expect(result.allowed).toBe(false);
    expect(result.count).toBe(201);
    expect(result.remaining).toBe(0);
  });

  test('uses correct Redis key format', async () => {
    const mockRedis = createMockRedis(1);
    await checkRateLimit('192.168.1.100', mockRedis);

    // The pipeline was created
    expect(mockRedis.pipeline).toHaveBeenCalled();
    // zremrangebyscore was called (removes old entries)
    expect(mockRedis._pipeline.zremrangebyscore).toHaveBeenCalledWith(
      'rate_limit:192.168.1.100',
      0,
      expect.any(Number)
    );
  });

  test('calls zremrangebyscore with window start timestamp', async () => {
    const mockRedis = createMockRedis(1);
    const before = Date.now() - 60000;
    await checkRateLimit('10.0.0.1', mockRedis);
    const after = Date.now() - 60000;

    const windowStartArg = mockRedis._pipeline.zremrangebyscore.mock.calls[0][2];
    expect(windowStartArg).toBeGreaterThanOrEqual(before);
    expect(windowStartArg).toBeLessThanOrEqual(after);
  });

  test('calls expire with TTL of 60 seconds', async () => {
    const mockRedis = createMockRedis(1);
    await checkRateLimit('10.0.0.1', mockRedis);

    expect(mockRedis._pipeline.expire).toHaveBeenCalledWith(
      'rate_limit:10.0.0.1',
      60
    );
  });

  test('executes all pipeline commands atomically', async () => {
    const mockRedis = createMockRedis(50);
    await checkRateLimit('1.2.3.4', mockRedis);

    expect(mockRedis._pipeline.zremrangebyscore).toHaveBeenCalledTimes(1);
    expect(mockRedis._pipeline.zadd).toHaveBeenCalledTimes(1);
    expect(mockRedis._pipeline.zcard).toHaveBeenCalledTimes(1);
    expect(mockRedis._pipeline.expire).toHaveBeenCalledTimes(1);
    expect(mockRedis._pipeline.exec).toHaveBeenCalledTimes(1);
  });
});
