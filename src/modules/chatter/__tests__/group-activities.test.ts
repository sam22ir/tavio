import { describe, expect, it } from 'vitest';
import { daysBetween, groupActivities } from '../ui/group-activities';
import { todayIso } from '../service';

const TODAY = '2026-10-10';
const row = (id: string, dueDate: string) => ({ id, dueDate });

describe('groupActivities', () => {
  it('splits rows into overdue, today and upcoming', () => {
    const g = groupActivities(
      [row('a', '2026-10-12'), row('b', '2026-10-09'), row('c', TODAY), row('d', '2026-09-01'), row('e', '2026-10-11')],
      TODAY,
    );
    expect(g.overdue.map((r) => r.id)).toEqual(['d', 'b']);
    expect(g.today.map((r) => r.id)).toEqual(['c']);
    expect(g.upcoming.map((r) => r.id)).toEqual(['e', 'a']);
  });

  it('keeps input order for equal due dates and returns empty buckets for no rows', () => {
    const g = groupActivities([row('x', TODAY), row('y', TODAY)], TODAY);
    expect(g.today.map((r) => r.id)).toEqual(['x', 'y']);
    expect(groupActivities([], TODAY)).toEqual({ overdue: [], today: [], upcoming: [] });
  });

  it('does not mutate its input', () => {
    const rows = [row('a', '2026-10-12'), row('b', '2026-10-09')];
    groupActivities(rows, TODAY);
    expect(rows.map((r) => r.id)).toEqual(['a', 'b']);
  });

  it('uses the Africa/Algiers calendar day for "today"', () => {
    // 23:30 UTC on 9 Oct is already 00:30 on 10 Oct in Algiers (UTC+1).
    const today = todayIso(new Date('2026-10-09T23:30:00Z'));
    expect(today).toBe('2026-10-10');
    const g = groupActivities([row('a', '2026-10-09'), row('b', '2026-10-10')], today);
    expect(g.overdue.map((r) => r.id)).toEqual(['a']);
    expect(g.today.map((r) => r.id)).toEqual(['b']);
  });
});

describe('daysBetween', () => {
  it('counts calendar days across month boundaries', () => {
    expect(daysBetween('2026-10-09', '2026-10-10')).toBe(1);
    expect(daysBetween('2026-09-30', '2026-10-02')).toBe(2);
    expect(daysBetween(TODAY, TODAY)).toBe(0);
    expect(daysBetween('2026-10-12', TODAY)).toBe(-2);
  });
});
