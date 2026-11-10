import { describe, expect, it } from 'vitest';
import { fillMonths, fillWeeks, monthKeys, weekKeys } from './series-buckets';

describe('weekKeys', () => {
  it('returns the last 8 Mondays, oldest first, ending with the current week', () => {
    // Wednesday 2026-11-11 in Algiers.
    const keys = weekKeys(new Date('2026-11-11T10:00:00Z'), 8);
    expect(keys).toHaveLength(8);
    expect(keys[7]).toBe('2026-11-09');
    expect(keys[0]).toBe('2026-09-21');
  });

  it('uses the Algeria date, not UTC: Sunday 23:30 UTC is already Monday in Algiers', () => {
    const keys = weekKeys(new Date('2026-11-08T23:30:00Z'), 2);
    expect(keys).toEqual(['2026-11-02', '2026-11-09']);
  });

  it('keeps a Sunday in the week that started on the previous Monday', () => {
    expect(weekKeys(new Date('2026-11-08T12:00:00Z'), 1)).toEqual(['2026-11-02']);
  });
});

describe('monthKeys', () => {
  it('returns the last 6 months across a year boundary', () => {
    expect(monthKeys(new Date('2026-02-10T10:00:00Z'), 6)).toEqual([
      '2025-09',
      '2025-10',
      '2025-11',
      '2025-12',
      '2026-01',
      '2026-02',
    ]);
  });

  it('uses the Algeria date at a month boundary', () => {
    expect(monthKeys(new Date('2026-10-31T23:30:00Z'), 1)).toEqual(['2026-11']);
  });
});

describe('fillWeeks', () => {
  it('zero-fills missing weeks and ignores rows outside the range', () => {
    const keys = ['2026-11-02', '2026-11-09'];
    const points = fillWeeks(keys, [
      { kind: 'created', week: '2026-11-09', n: 3 },
      { kind: 'won', week: '2026-11-09', n: 1 },
      { kind: 'created', week: '2026-01-05', n: 9 },
    ]);
    expect(points).toEqual([
      { week: '2026-11-02', created: 0, won: 0 },
      { week: '2026-11-09', created: 3, won: 1 },
    ]);
  });
});

describe('fillMonths', () => {
  it('zero-fills missing months and ignores rows outside the range', () => {
    const points = fillMonths(['2026-10', '2026-11'], [
      { month: '2026-10', cents: 12_500n },
      { month: '2025-01', cents: 99n },
    ]);
    expect(points).toEqual([
      { month: '2026-10', collectedCents: 12_500n },
      { month: '2026-11', collectedCents: 0n },
    ]);
  });
});
