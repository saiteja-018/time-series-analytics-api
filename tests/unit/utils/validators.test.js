'use strict';

const { isValidIso8601, validateEventPayload, validateAnalyticsQuery } = require('../../../src/utils/validators');

describe('isValidIso8601', () => {
  test('accepts valid UTC timestamp with Z', () => {
    expect(isValidIso8601('2023-10-01T14:30:00Z')).toBe(true);
  });

  test('accepts timestamp with milliseconds', () => {
    expect(isValidIso8601('2023-10-01T14:30:00.123Z')).toBe(true);
  });

  test('accepts timestamp with timezone offset', () => {
    expect(isValidIso8601('2023-10-01T14:30:00+05:30')).toBe(true);
  });

  test('accepts timestamp with negative offset', () => {
    expect(isValidIso8601('2023-10-01T14:30:00-07:00')).toBe(true);
  });

  test('rejects plain date string', () => {
    expect(isValidIso8601('2023-10-01')).toBe(false);
  });

  test('rejects invalid date', () => {
    expect(isValidIso8601('not-a-date')).toBe(false);
  });

  test('rejects non-string values', () => {
    expect(isValidIso8601(12345)).toBe(false);
    expect(isValidIso8601(null)).toBe(false);
    expect(isValidIso8601(undefined)).toBe(false);
  });

  test('rejects empty string', () => {
    expect(isValidIso8601('')).toBe(false);
  });
});

describe('validateEventPayload', () => {
  test('accepts valid payload with all fields', () => {
    const result = validateEventPayload({
      event_type: 'pageview',
      timestamp: '2023-10-01T14:30:00Z',
      metadata: { url: '/home' },
    });
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  test('accepts payload without optional fields', () => {
    const result = validateEventPayload({ event_type: 'click' });
    expect(result.valid).toBe(true);
  });

  test('rejects missing event_type', () => {
    const result = validateEventPayload({ timestamp: '2023-10-01T14:30:00Z' });
    expect(result.valid).toBe(false);
    expect(result.errors).toContainEqual(expect.stringContaining('event_type'));
  });

  test('rejects empty event_type', () => {
    const result = validateEventPayload({ event_type: '   ' });
    expect(result.valid).toBe(false);
  });

  test('rejects event_type longer than 50 chars', () => {
    const result = validateEventPayload({ event_type: 'a'.repeat(51) });
    expect(result.valid).toBe(false);
  });

  test('rejects invalid ISO timestamp', () => {
    const result = validateEventPayload({
      event_type: 'pageview',
      timestamp: '2023/10/01',
    });
    expect(result.valid).toBe(false);
    expect(result.errors).toContainEqual(expect.stringContaining('ISO 8601'));
  });

  test('rejects non-object metadata', () => {
    const result = validateEventPayload({
      event_type: 'pageview',
      metadata: 'invalid',
    });
    expect(result.valid).toBe(false);
  });

  test('rejects null body', () => {
    const result = validateEventPayload(null);
    expect(result.valid).toBe(false);
  });
});

describe('validateAnalyticsQuery', () => {
  const valid = {
    start_date: '2023-10-01T00:00:00Z',
    end_date: '2023-10-02T00:00:00Z',
    interval: 'hour',
  };

  test('accepts valid hour query', () => {
    expect(validateAnalyticsQuery(valid).valid).toBe(true);
  });

  test('accepts valid day query', () => {
    expect(validateAnalyticsQuery({ ...valid, interval: 'day' }).valid).toBe(true);
  });

  test('accepts with optional event_type', () => {
    expect(validateAnalyticsQuery({ ...valid, event_type: 'pageview' }).valid).toBe(true);
  });

  test('rejects missing start_date', () => {
    const { start_date, ...rest } = valid;
    const result = validateAnalyticsQuery(rest);
    expect(result.valid).toBe(false);
    expect(result.errors).toContainEqual(expect.stringContaining('start_date'));
  });

  test('rejects invalid interval', () => {
    const result = validateAnalyticsQuery({ ...valid, interval: 'week' });
    expect(result.valid).toBe(false);
    expect(result.errors).toContainEqual(expect.stringContaining('interval'));
  });

  test('rejects start_date >= end_date', () => {
    const result = validateAnalyticsQuery({
      ...valid,
      start_date: '2023-10-02T00:00:00Z',
      end_date: '2023-10-01T00:00:00Z',
    });
    expect(result.valid).toBe(false);
    expect(result.errors).toContainEqual(expect.stringContaining('before'));
  });
});
