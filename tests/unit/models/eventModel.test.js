'use strict';

// Full mock of the db module
jest.mock('../../../src/models/db');

const db = require('../../../src/models/db');
const {
  insertEvent,
  queryRawEvents,
  deleteOldEvents,
  countRawEvents,
  getRawEventAggregatesForHour,
} = require('../../../src/models/eventModel');

// Setup mock query responses
beforeEach(() => {
  jest.clearAllMocks();
});

describe('insertEvent', () => {
  test('inserts event with all fields', async () => {
    db.query.mockResolvedValue({
      rows: [{
        id: 'uuid-1',
        event_type: 'pageview',
        timestamp: '2023-10-01T14:30:00.000Z',
        metadata: { url: '/home' },
      }],
    });

    const result = await insertEvent({
      event_type: 'pageview',
      timestamp: '2023-10-01T14:30:00Z',
      metadata: { url: '/home' },
    });

    expect(result.event_type).toBe('pageview');
    expect(db.query).toHaveBeenCalledTimes(1);
    const sql = db.query.mock.calls[0][0];
    expect(sql).toContain('INSERT INTO raw_events');
  });

  test('uses empty object for metadata by default', async () => {
    db.query.mockResolvedValue({
      rows: [{ id: 'uuid-2', event_type: 'click', timestamp: new Date().toISOString(), metadata: {} }],
    });

    await insertEvent({ event_type: 'click', timestamp: new Date().toISOString() });
    const params = db.query.mock.calls[0][1];
    expect(params[2]).toBe('{}');
  });
});

describe('queryRawEvents', () => {
  test('queries without event_type filter', async () => {
    db.query.mockResolvedValue({ rows: [] });
    const result = await queryRawEvents('2023-10-01T00:00:00Z', '2023-10-02T00:00:00Z');
    expect(result).toEqual([]);
    const sql = db.query.mock.calls[0][0];
    expect(sql).toContain('FROM raw_events');
    expect(sql).not.toContain('AND event_type');
  });

  test('queries with event_type filter', async () => {
    db.query.mockResolvedValue({ rows: [{ bucket: '2023-10-01T00:00:00Z', event_type: 'click', count: 5 }] });
    await queryRawEvents('2023-10-01T00:00:00Z', '2023-10-02T00:00:00Z', 'click');
    const sql = db.query.mock.calls[0][0];
    expect(sql).toContain('event_type');
    const params = db.query.mock.calls[0][1];
    expect(params).toContain('click');
  });
});

describe('deleteOldEvents', () => {
  test('deletes events and returns count', async () => {
    db.query.mockResolvedValue({ rowCount: 42 });
    const cutoff = new Date('2023-09-01T00:00:00Z');
    const count = await deleteOldEvents(cutoff);
    expect(count).toBe(42);
    expect(db.query.mock.calls[0][0]).toContain('DELETE FROM raw_events');
  });
});

describe('countRawEvents', () => {
  test('returns total count', async () => {
    db.query.mockResolvedValue({ rows: [{ count: '1234' }] });
    const count = await countRawEvents();
    expect(count).toBe(1234);
  });
});

describe('getRawEventAggregatesForHour', () => {
  test('returns aggregated counts for a specific hour', async () => {
    db.query.mockResolvedValue({
      rows: [{ event_type: 'pageview', count: '100' }],
    });
    const start = new Date('2023-10-01T14:00:00Z');
    const end = new Date('2023-10-01T15:00:00Z');
    const result = await getRawEventAggregatesForHour(start, end);
    expect(result[0].event_type).toBe('pageview');
  });
});
