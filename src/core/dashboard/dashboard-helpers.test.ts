import { describe, expect, it } from 'vitest';
import {
  OTHER_KEY,
  ageDays,
  capSegments,
  donutSlices,
  funnelShape,
  groupSources,
  initials,
  shareOf,
  sparklinePaths,
  tintPercent,
  trendPct,
} from './dashboard-helpers';

describe('trendPct', () => {
  it('is null without a previous period', () => {
    expect(trendPct(5, 0)).toBeNull();
    expect(trendPct(0, 0)).toBeNull();
  });
  it('rounds the change', () => {
    expect(trendPct(12, 10)).toBe(20);
    expect(trendPct(7, 10)).toBe(-30);
    expect(trendPct(10, 10)).toBe(0);
    expect(trendPct(1, 3)).toBe(-67);
  });
});

describe('shareOf', () => {
  it('clamps and guards zero totals', () => {
    expect(shareOf(1, 4)).toBe(0.25);
    expect(shareOf(5, 4)).toBe(1);
    expect(shareOf(1, 0)).toBe(0);
  });
});

describe('initials', () => {
  it('uses first and last word', () => {
    expect(initials('Samir Saadi')).toBe('SS');
    expect(initials('  achat frigo oran ')).toBe('AO');
    expect(initials('Madame')).toBe('M');
    expect(initials('')).toBe('?');
    expect(initials('سمير سعدي')).toBe('سس');
  });
});

describe('ageDays', () => {
  it('floors whole days and never goes negative', () => {
    const now = new Date('2026-11-10T12:00:00Z');
    expect(ageDays(new Date('2026-11-08T13:00:00Z'), now)).toBe(1);
    expect(ageDays(new Date('2026-11-10T11:00:00Z'), now)).toBe(0);
    expect(ageDays(new Date('2026-11-11T11:00:00Z'), now)).toBe(0);
  });
});

describe('capSegments', () => {
  const seg = (key: string, count: number) => ({ key, label: key, count });
  it('drops empty segments and keeps order', () => {
    expect(capSegments([seg('a', 2), seg('b', 0), seg('c', 1)], 'Other').map((s) => s.key)).toEqual(['a', 'c']);
  });
  it('groups the smallest into a trailing other segment above the cap', () => {
    const items = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((k, i) => seg(k, i === 2 ? 20 : i + 1));
    const out = capSegments(items, 'Other', 7);
    expect(out).toHaveLength(7);
    expect(out[6]).toEqual({ key: OTHER_KEY, label: 'Other', count: 3 });
    expect(out.slice(0, 6).map((s) => s.key)).toEqual(['c', 'd', 'e', 'f', 'g', 'h']);
    expect(out.reduce((s, x) => s + x.count, 0)).toBe(items.reduce((s, x) => s + x.count, 0));
  });
  it('does not group at exactly the cap', () => {
    const items = Array.from({ length: 7 }, (_, i) => seg(`s${i}`, 1));
    expect(capSegments(items, 'Other', 7)).toHaveLength(7);
    expect(capSegments(items, 'Other', 7).some((s) => s.key === OTHER_KEY)).toBe(false);
  });
});

describe('groupSources', () => {
  it('folds unset sources into other and sorts by count', () => {
    expect(
      groupSources([
        { source: 'phone', count: 2 },
        { source: null, count: 3 },
        { source: 'other', count: 1 },
        { source: 'web', count: 0 },
      ]),
    ).toEqual([
      { source: 'other', count: 4 },
      { source: 'phone', count: 2 },
    ]);
  });
});

describe('tintPercent', () => {
  it('runs from full accent to a light tint', () => {
    expect(tintPercent(0, 1)).toBe(100);
    expect(tintPercent(0, 5)).toBe(100);
    expect(tintPercent(4, 5)).toBe(35);
  });
});

describe('funnelShape', () => {
  it('returns one four-point polygon per segment, the tallest at full height', () => {
    const { points } = funnelShape([10, 5, 1], 300, 100, 0);
    expect(points).toHaveLength(3);
    expect(points[0]!.split(' ')).toHaveLength(4);
    expect(points[0]!.startsWith('0,0 ')).toBe(true);
  });
  it('is empty without segments', () => {
    expect(funnelShape([], 300, 100).points).toEqual([]);
  });
  it('keeps small counts visible and tapers continuously', () => {
    const { points } = funnelShape([100, 1], 200, 100, 0, 0.2);
    // boundary height = (100 + 20) / 2 = 60: first segment ends and second starts at y 20..80
    expect(points[0]!.split(' ')[1]).toBe('100,20');
    expect(points[1]!.startsWith('100,20 ')).toBe(true);
  });
  it('uses sqrt scaling with a 30% floor by default', () => {
    const { points } = funnelShape([92, 5], 200, 100, 0);
    // second segment own height = max(sqrt(5/92), 0.3) = 0.3 -> 30; boundary = (100 + 30) / 2 = 65
    expect(points[1]!.startsWith('100,17.5 ')).toBe(true);
  });
});

describe('sparklinePaths', () => {
  it('draws a line and a closed area', () => {
    const { line, area } = sparklinePaths([0, 5, 10], 100, 20, 0);
    expect(line).toBe('M0,20 L50,10 L100,0');
    expect(area.endsWith('L100,20 L0,20 Z')).toBe(true);
  });
  it('draws a flat series along the middle', () => {
    expect(sparklinePaths([3, 3], 100, 20).line).toBe('M0,10 L100,10');
  });
  it('is empty without values', () => {
    expect(sparklinePaths([], 100, 20)).toEqual({ line: '', area: '' });
  });
});

describe('donutSlices', () => {
  it('splits the circumference by share with offsets', () => {
    const s = donutSlices([1, 1], 0);
    expect(s).toEqual([
      { length: 50, offset: -0 },
      { length: 50, offset: -50 },
    ]);
  });
  it('has no gap for a single slice', () => {
    expect(donutSlices([4])[0]!.length).toBe(100);
  });
  it('is empty for a zero total', () => {
    expect(donutSlices([0, 0])).toEqual([]);
  });
});
