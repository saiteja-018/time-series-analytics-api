'use strict';

jest.mock('../../../src/models/statsModel');
const { aggregateDayFromHourly } = require('../../../src/models/statsModel');
const { runDailyAggregation } = require('../../../src/workers/dailyAggregation');

beforeEach(() => jest.clearAllMocks());

describe('runDailyAggregation', () => {
  test('processes each complete day in the range', async () => {
    aggregateDayFromHourly.mockResolvedValue();

    const now = new Date('2023-10-15T10:00:00Z');
    const from = new Date('2023-10-12T00:00:00Z');

    const result = await runDailyAggregation(from, now);

    // Oct 12, 13, 14 = 3 complete days
    expect(result.processedDays).toBe(3);
    expect(aggregateDayFromHourly).toHaveBeenCalledTimes(3);
  });

  test('is idempotent — running twice produces same call count', async () => {
    aggregateDayFromHourly.mockResolvedValue();

    const now = new Date('2023-10-15T10:00:00Z');
    const from = new Date('2023-10-13T00:00:00Z');

    await runDailyAggregation(from, now);
    const first = aggregateDayFromHourly.mock.calls.length;

    jest.clearAllMocks();
    await runDailyAggregation(from, now);
    const second = aggregateDayFromHourly.mock.calls.length;

    expect(first).toBe(second);
  });

  test('returns 0 if today is the start date', async () => {
    const now = new Date('2023-10-15T10:00:00Z');
    const from = new Date('2023-10-15T00:00:00Z');

    const result = await runDailyAggregation(from, now);
    expect(result.processedDays).toBe(0);
  });
});
