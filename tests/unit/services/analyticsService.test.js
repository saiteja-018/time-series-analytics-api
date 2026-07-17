'use strict';

jest.mock('../../../src/models/eventModel');
jest.mock('../../../src/models/statsModel');

const { queryRawEvents } = require('../../../src/models/eventModel');
const {
  queryHourlyStats,
  queryDailyStats,
  getDashboardSummary,
} = require('../../../src/models/statsModel');

const { getAnalytics, getDashboard, mergeResults, aggregateToDay } = require('../../../src/services/analyticsService');

// FIXED_NOW = 2023-10-15T14:30:00.000Z
// lastCompleteHour (UTC) = 2023-10-15T14:00:00.000Z
// todayStart (UTC) = 2023-10-15T00:00:00.000Z
const FIXED_NOW_MS = new Date('2023-10-15T14:30:00.000Z').getTime();

let realDateNow;

beforeAll(() => {
  realDateNow = Date.now;
  Date.now = jest.fn(() => FIXED_NOW_MS);
  // Override the no-arg Date constructor via jest.spyOn on global
});

afterAll(() => {
  Date.now = realDateNow;
});

beforeEach(() => {
  jest.clearAllMocks();
  Date.now = jest.fn(() => FIXED_NOW_MS);
});

// Helper to simulate what the service does: new Date() → FIXED_NOW
// We test by injecting dates that align with FIXED_NOW boundaries

describe('getAnalytics - hour interval', () => {
  // lastCompleteHour = 2023-10-15T14:00:00Z (FIXED_NOW truncated to hour)

  test('routes entirely historical range to hourly_stats', async () => {
    queryHourlyStats.mockResolvedValue([
      { bucket: '2023-10-14T10:00:00Z', event_type: 'pageview', count: 50 },
    ]);

    // end_date is before lastCompleteHour (14:00)
    const result = await getAnalytics({
      start_date: '2023-10-14T10:00:00Z',
      end_date: '2023-10-14T12:00:00Z',
      interval: 'hour',
    });

    expect(queryHourlyStats).toHaveBeenCalledTimes(1);
    expect(queryRawEvents).not.toHaveBeenCalled();
    expect(result[0].count).toBe(50);
  });

  test('routes current-hour range to raw_events', async () => {
    queryRawEvents.mockResolvedValue([
      { bucket: '2023-10-15T14:00:00Z', event_type: 'click', count: 10 },
    ]);

    // start_date == lastCompleteHour (14:00), so startDate >= lastCompleteHour
    const result = await getAnalytics({
      start_date: '2023-10-15T14:00:00Z',
      end_date: '2023-10-15T14:30:00Z',
      interval: 'hour',
    });

    expect(queryRawEvents).toHaveBeenCalledTimes(1);
    expect(queryHourlyStats).not.toHaveBeenCalled();
    expect(result[0].count).toBe(10);
  });

  test('merges historical and realtime for boundary-spanning range', async () => {
    queryHourlyStats.mockResolvedValue([
      { bucket: '2023-10-15T13:00:00Z', event_type: 'pageview', count: 100 },
    ]);
    queryRawEvents.mockResolvedValue([
      { bucket: '2023-10-15T14:00:00Z', event_type: 'pageview', count: 25 },
    ]);

    // start < lastCompleteHour(14:00) AND end > lastCompleteHour → merge
    const result = await getAnalytics({
      start_date: '2023-10-15T13:00:00Z',
      end_date: '2023-10-15T14:30:00Z',
      interval: 'hour',
    });

    expect(queryHourlyStats).toHaveBeenCalledTimes(1);
    expect(queryRawEvents).toHaveBeenCalledTimes(1);
    expect(result).toHaveLength(2);
  });
});

describe('getAnalytics - day interval', () => {
  // todayStart = 2023-10-15T00:00:00Z

  test('routes entirely historical range to daily_stats', async () => {
    queryDailyStats.mockResolvedValue([
      { bucket: '2023-10-10T00:00:00Z', event_type: 'signup', count: 200 },
    ]);

    // end_date <= todayStart
    const result = await getAnalytics({
      start_date: '2023-10-10T00:00:00Z',
      end_date: '2023-10-12T00:00:00Z',
      interval: 'day',
    });

    expect(queryDailyStats).toHaveBeenCalledTimes(1);
    expect(result[0].count).toBe(200);
  });
});

describe('mergeResults', () => {
  test('sums counts for duplicate bucket + event_type', () => {
    const rows = [
      { bucket: '2023-10-01T10:00:00Z', event_type: 'pageview', count: 100 },
      { bucket: '2023-10-01T10:00:00Z', event_type: 'pageview', count: 50 },
      { bucket: '2023-10-01T11:00:00Z', event_type: 'pageview', count: 30 },
    ];
    const merged = mergeResults(rows);
    expect(merged).toHaveLength(2);
    const first = merged.find((r) => r.bucket === '2023-10-01T10:00:00.000Z');
    expect(first.count).toBe(150);
  });

  test('preserves distinct event types', () => {
    const rows = [
      { bucket: '2023-10-01T10:00:00Z', event_type: 'pageview', count: 10 },
      { bucket: '2023-10-01T10:00:00Z', event_type: 'click', count: 5 },
    ];
    const merged = mergeResults(rows);
    expect(merged).toHaveLength(2);
  });
});

describe('aggregateToDay', () => {
  test('aggregates hourly rows to day buckets', () => {
    const rows = [
      { bucket: '2023-10-01T10:00:00Z', event_type: 'pageview', count: 100 },
      { bucket: '2023-10-01T11:00:00Z', event_type: 'pageview', count: 200 },
      { bucket: '2023-10-01T12:00:00Z', event_type: 'click', count: 50 },
    ];
    const daily = aggregateToDay(rows);
    expect(daily).toHaveLength(2); // pageview and click for same day
    const pageviews = daily.find((r) => r.event_type === 'pageview');
    expect(pageviews.count).toBe(300);
  });
});

describe('getDashboard', () => {
  test('returns formatted dashboard metrics', async () => {
    getDashboardSummary.mockResolvedValue([
      { event_type: 'pageview', last_24h_count: 1000 },
    ]);
    const result = await getDashboard();
    expect(result[0].event_type).toBe('pageview');
    expect(result[0].last_24h_count).toBe(1000);
  });
});
