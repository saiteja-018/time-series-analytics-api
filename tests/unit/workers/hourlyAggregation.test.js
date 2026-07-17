'use strict';

jest.mock('../../../src/models/statsModel');
const { aggregateHourFromRaw } = require('../../../src/models/statsModel');

const { runHourlyAggregation } = require('../../../src/workers/hourlyAggregation');

beforeEach(() => {
  jest.clearAllMocks();
});

describe('runHourlyAggregation', () => {
  test('processes each complete hour in the range', async () => {
    aggregateHourFromRaw.mockResolvedValue();

    // Use exact UTC hour boundaries to avoid timezone issues
    const now = new Date('2023-10-15T15:00:00.000Z'); // lastCompleteHour = 15:00 UTC
    const from = new Date('2023-10-15T12:00:00.000Z');

    const result = await runHourlyAggregation(from, now);

    // 12:00, 13:00, 14:00 = 3 complete hours
    expect(result.processedHours).toBe(3);
    expect(aggregateHourFromRaw).toHaveBeenCalledTimes(3);
  });

  test('calls aggregateHourFromRaw with correct hour boundaries', async () => {
    aggregateHourFromRaw.mockResolvedValue();

    const now = new Date('2023-10-15T14:00:00.000Z'); // lastCompleteHour = 14:00 UTC
    const from = new Date('2023-10-15T12:00:00.000Z');

    await runHourlyAggregation(from, now);

    expect(aggregateHourFromRaw).toHaveBeenCalledTimes(2); // 12-13, 13-14

    const firstCall = aggregateHourFromRaw.mock.calls[0];
    expect(firstCall[0]).toEqual(new Date('2023-10-15T12:00:00.000Z'));
    expect(firstCall[1]).toEqual(new Date('2023-10-15T13:00:00.000Z'));

    const secondCall = aggregateHourFromRaw.mock.calls[1];
    expect(secondCall[0]).toEqual(new Date('2023-10-15T13:00:00.000Z'));
    expect(secondCall[1]).toEqual(new Date('2023-10-15T14:00:00.000Z'));
  });

  test('is idempotent — running twice produces same number of calls', async () => {
    aggregateHourFromRaw.mockResolvedValue();

    const now = new Date('2023-10-15T15:00:00.000Z');
    const from = new Date('2023-10-15T13:00:00.000Z');

    await runHourlyAggregation(from, now);
    const firstRunCalls = aggregateHourFromRaw.mock.calls.length;

    jest.clearAllMocks();
    await runHourlyAggregation(from, now);
    const secondRunCalls = aggregateHourFromRaw.mock.calls.length;

    expect(firstRunCalls).toBe(secondRunCalls);
  });

  test('returns 0 if from equals lastCompleteHour', async () => {
    // from=15:00, now=15:30 → lastCompleteHour=15:00 → from >= lastCompleteHour → 0
    const now = new Date('2023-10-15T15:30:00.000Z');
    const from = new Date('2023-10-15T15:00:00.000Z');

    const result = await runHourlyAggregation(from, now);

    expect(result.processedHours).toBe(0);
    expect(aggregateHourFromRaw).not.toHaveBeenCalled();
  });

  test('continues processing even if one hour fails', async () => {
    aggregateHourFromRaw
      .mockRejectedValueOnce(new Error('DB error'))
      .mockResolvedValue();

    const now = new Date('2023-10-15T15:00:00.000Z');
    const from = new Date('2023-10-15T12:00:00.000Z');

    const result = await runHourlyAggregation(from, now);

    // 3 hours attempted, 1 threw → 2 processed successfully
    expect(result.processedHours).toBe(2);
    expect(aggregateHourFromRaw).toHaveBeenCalledTimes(3);
  });
});
