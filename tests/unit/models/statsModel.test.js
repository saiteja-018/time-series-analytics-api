'use strict';

jest.mock('../../../src/models/db');

const db = require('../../../src/models/db');
const {
  aggregateHourFromRaw,
  queryHourlyStats,
  aggregateDayFromHourly,
  queryDailyStats,
  getDashboardSummary,
  upsertHourlyStats,
} = require('../../../src/models/statsModel');

beforeEach(() => {
  jest.clearAllMocks();
});

describe('aggregateHourFromRaw', () => {
  test('calls UPSERT query with correct params', async () => {
    db.query.mockResolvedValue({ rows: [] });
    const start = new Date('2023-10-01T14:00:00Z');
    const end = new Date('2023-10-01T15:00:00Z');
    await aggregateHourFromRaw(start, end);
    expect(db.query).toHaveBeenCalledTimes(1);
    const sql = db.query.mock.calls[0][0];
    expect(sql).toContain('INSERT INTO hourly_stats');
    expect(sql).toContain('ON CONFLICT');
  });
});

describe('queryHourlyStats', () => {
  test('queries without event_type filter', async () => {
    db.query.mockResolvedValue({ rows: [] });
    await queryHourlyStats('2023-10-01T00:00:00Z', '2023-10-02T00:00:00Z');
    const sql = db.query.mock.calls[0][0];
    expect(sql).toContain('FROM hourly_stats');
    expect(sql).not.toContain('AND event_type');
  });

  test('queries with event_type filter', async () => {
    db.query.mockResolvedValue({ rows: [] });
    await queryHourlyStats('2023-10-01T00:00:00Z', '2023-10-02T00:00:00Z', 'click');
    const params = db.query.mock.calls[0][1];
    expect(params).toContain('click');
  });
});

describe('aggregateDayFromHourly', () => {
  test('calls UPSERT into daily_stats', async () => {
    db.query.mockResolvedValue({ rows: [] });
    const start = new Date('2023-10-01T00:00:00Z');
    const end = new Date('2023-10-02T00:00:00Z');
    await aggregateDayFromHourly(start, end);
    const sql = db.query.mock.calls[0][0];
    expect(sql).toContain('INSERT INTO daily_stats');
    expect(sql).toContain('ON CONFLICT');
  });
});

describe('queryDailyStats', () => {
  test('queries daily stats in range', async () => {
    db.query.mockResolvedValue({ rows: [] });
    await queryDailyStats('2023-10-01T00:00:00Z', '2023-10-07T00:00:00Z');
    const sql = db.query.mock.calls[0][0];
    expect(sql).toContain('FROM daily_stats');
  });

  test('queries with event_type filter', async () => {
    db.query.mockResolvedValue({ rows: [] });
    await queryDailyStats('2023-10-01T00:00:00Z', '2023-10-07T00:00:00Z', 'pageview');
    const params = db.query.mock.calls[0][1];
    expect(params).toContain('pageview');
  });
});

describe('getDashboardSummary', () => {
  test('returns formatted summary', async () => {
    db.query.mockResolvedValue({
      rows: [{ event_type: 'pageview', last_24h_count: '5000' }],
    });
    const result = await getDashboardSummary();
    expect(result[0].last_24h_count).toBe(5000);
  });
});

describe('upsertHourlyStats', () => {
  test('does nothing for empty rows', async () => {
    await upsertHourlyStats([]);
    expect(db.getClient).not.toHaveBeenCalled();
  });

  test('upserts rows in a transaction', async () => {
    const mockClient = {
      query: jest.fn().mockResolvedValue({}),
      release: jest.fn(),
    };
    db.getClient.mockResolvedValue(mockClient);

    await upsertHourlyStats([
      { bucket_time: new Date('2023-10-01T14:00:00Z'), event_type: 'pageview', event_count: 100 },
    ]);

    expect(mockClient.query).toHaveBeenCalledWith('BEGIN');
    expect(mockClient.query).toHaveBeenCalledWith('COMMIT');
    expect(mockClient.release).toHaveBeenCalled();
  });

  test('rolls back on error', async () => {
    const mockClient = {
      query: jest.fn()
        .mockResolvedValueOnce({})  // BEGIN
        .mockRejectedValueOnce(new Error('constraint violation')),  // INSERT fails
      release: jest.fn(),
    };
    db.getClient.mockResolvedValue(mockClient);

    await expect(upsertHourlyStats([
      { bucket_time: new Date(), event_type: 'click', event_count: 10 },
    ])).rejects.toThrow('constraint violation');

    expect(mockClient.query).toHaveBeenCalledWith('ROLLBACK');
    expect(mockClient.release).toHaveBeenCalled();
  });
});
