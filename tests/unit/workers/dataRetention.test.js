'use strict';

jest.mock('../../../src/models/eventModel');
const { deleteOldEvents } = require('../../../src/models/eventModel');
const { runDataRetention } = require('../../../src/workers/dataRetention');

beforeEach(() => jest.clearAllMocks());

describe('runDataRetention', () => {
  test('deletes events older than 30 days by default', async () => {
    deleteOldEvents.mockResolvedValue(500);

    const result = await runDataRetention();

    expect(deleteOldEvents).toHaveBeenCalledTimes(1);
    const cutoff = deleteOldEvents.mock.calls[0][0];

    // The cutoff should be approximately 30 days ago
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const diff = Math.abs(cutoff.getTime() - thirtyDaysAgo.getTime());
    expect(diff).toBeLessThan(5000); // within 5 seconds

    expect(result.deletedCount).toBe(500);
  });

  test('respects custom retention days', async () => {
    deleteOldEvents.mockResolvedValue(100);

    await runDataRetention(7);

    const cutoff = deleteOldEvents.mock.calls[0][0];
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    const diff = Math.abs(cutoff.getTime() - sevenDaysAgo.getTime());
    expect(diff).toBeLessThan(5000);
  });

  test('returns 0 deleted if no old events exist', async () => {
    deleteOldEvents.mockResolvedValue(0);

    const result = await runDataRetention(30);
    expect(result.deletedCount).toBe(0);
  });

  test('propagates errors from deleteOldEvents', async () => {
    deleteOldEvents.mockRejectedValue(new Error('DB connection lost'));
    await expect(runDataRetention()).rejects.toThrow('DB connection lost');
  });
});
