import { describe, expect, it } from 'vitest';
import { computeNextDueAt } from '@/lib/schedule.js';

const nextRun = (at: string, timezone: string, from: string) =>
  new Date(
    computeNextDueAt({ at, timezone }, Date.parse(from)) as number,
  ).toISOString();

describe('a daily time', () => {
  it.each([
    [
      'later today',
      '07:00',
      '2026-07-01T10:59:00Z',
      '2026-07-01T11:00:00.000Z',
    ],
    [
      'tomorrow once it has run',
      '07:00',
      '2026-07-01T11:00:00Z',
      '2026-07-02T11:00:00.000Z',
    ],
    [
      'over the end of a month',
      '07:00',
      '2026-01-31T13:00:00Z',
      '2026-02-01T12:00:00.000Z',
    ],
  ])('comes %s', (_, at, from, next) => {
    expect(nextRun(at, 'America/New_York', from)).toBe(next);
  });
});

describe('when the clocks go forward', () => {
  it.each([
    [
      'New York',
      'America/New_York',
      '07:00',
      '2026-03-07T13:00:00Z',
      '2026-03-08T11:00:00.000Z',
    ],
    [
      'London',
      'Europe/London',
      '07:00',
      '2026-03-28T13:00:00Z',
      '2026-03-29T06:00:00.000Z',
    ],
    [
      'Sydney',
      'Australia/Sydney',
      '07:00',
      '2026-10-03T00:00:00Z',
      '2026-10-03T20:00:00.000Z',
    ],
  ])('a morning time in %s keeps its hour', (_, zone, at, from, next) => {
    expect(nextRun(at, zone, from)).toBe(next);
  });

  it.each([
    [
      'New York',
      'America/New_York',
      '02:30',
      '2026-03-07T13:00:00Z',
      '2026-03-08T07:30:00.000Z',
    ],
    [
      'London',
      'Europe/London',
      '01:30',
      '2026-03-28T13:00:00Z',
      '2026-03-29T01:30:00.000Z',
    ],
    [
      'Sydney',
      'Australia/Sydney',
      '02:30',
      '2026-10-03T00:00:00Z',
      '2026-10-03T16:30:00.000Z',
    ],
  ])('a time in the skipped hour in %s runs an hour later', (_, zone, at, from, next) => {
    expect(nextRun(at, zone, from)).toBe(next);
  });

  it('a slip that runs at 23:30 the night before does not miss the short day', () => {
    expect(nextRun('23:30', 'America/New_York', '2026-03-08T04:30:20Z')).toBe(
      '2026-03-09T03:30:00.000Z',
    );
  });
});

describe('when the clocks go back', () => {
  it.each([
    [
      'New York',
      'America/New_York',
      '07:00',
      '2026-10-31T13:00:00Z',
      '2026-11-01T12:00:00.000Z',
    ],
    [
      'London',
      'Europe/London',
      '07:00',
      '2026-10-24T13:00:00Z',
      '2026-10-25T07:00:00.000Z',
    ],
    [
      'Sydney',
      'Australia/Sydney',
      '07:00',
      '2026-04-04T00:00:00Z',
      '2026-04-04T21:00:00.000Z',
    ],
  ])('a morning time in %s keeps its hour', (_, zone, at, from, next) => {
    expect(nextRun(at, zone, from)).toBe(next);
  });

  it.each([
    [
      'New York',
      'America/New_York',
      '01:30',
      '2026-10-31T13:00:00Z',
      '2026-11-01T05:30:00.000Z',
    ],
    [
      'London',
      'Europe/London',
      '01:30',
      '2026-10-24T13:00:00Z',
      '2026-10-25T00:30:00.000Z',
    ],
    [
      'Sydney',
      'Australia/Sydney',
      '02:30',
      '2026-04-04T00:00:00Z',
      '2026-04-04T15:30:00.000Z',
    ],
  ])('a time in the repeated hour in %s runs the first time', (_, zone, at, from, next) => {
    expect(nextRun(at, zone, from)).toBe(next);
  });

  it('and does not run again when the hour repeats', () => {
    expect(nextRun('01:30', 'America/New_York', '2026-11-01T05:30:20Z')).toBe(
      '2026-11-02T06:30:00.000Z',
    );
  });
});
