/** Pure helpers for the dashboard: trends, grouping, chart geometry. No I/O, so they are unit tested. */

/** Percent change from `previous` to `current`, rounded. Null when there is no previous period (previous <= 0). */
export function trendPct(current: number, previous: number): number | null {
  if (!(previous > 0)) return null;
  return Math.round(((current - previous) / previous) * 100);
}

/** Share of `part` in `total` between 0 and 1. 0 when total is not positive. */
export function shareOf(part: number, total: number): number {
  return total > 0 ? Math.min(Math.max(part / total, 0), 1) : 0;
}

/** Up to two initials of a name, upper-cased. "?" for an empty name. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  const first = Array.from(words[0]!)[0] ?? '';
  const second = words.length > 1 ? (Array.from(words[words.length - 1]!)[0] ?? '') : '';
  return (first + second).toLocaleUpperCase();
}

/** Whole days between two instants, never negative. */
export function ageDays(from: Date, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - from.getTime()) / 86_400_000));
}

export interface Segment {
  key: string;
  label: string;
  count: number;
}

export const OTHER_KEY = '__other';

/**
 * Segments with a count, in their original order. When more than `max` remain, the `max - 1` largest are kept
 * (ties go to the earlier one) and the rest are summed into one trailing "other" segment.
 */
export function capSegments(items: readonly Segment[], otherLabel: string, max = 7): Segment[] {
  const withLeads = items.filter((i) => i.count > 0);
  if (withLeads.length <= max) return withLeads;
  const keep = new Set(
    withLeads
      .map((item, index) => ({ item, index }))
      .sort((a, b) => b.item.count - a.item.count || a.index - b.index)
      .slice(0, max - 1)
      .map((x) => x.item.key),
  );
  const kept = withLeads.filter((i) => keep.has(i.key));
  const rest = withLeads.filter((i) => !keep.has(i.key));
  return [...kept, { key: OTHER_KEY, label: otherLabel, count: rest.reduce((s, i) => s + i.count, 0) }];
}

/** Source counts with unset sources folded into "other", largest first. */
export function groupSources(rows: readonly { source: string | null; count: number }[]): { source: string; count: number }[] {
  const merged = new Map<string, number>();
  for (const r of rows) {
    if (r.count <= 0) continue;
    const key = r.source && r.source.length > 0 ? r.source : 'other';
    merged.set(key, (merged.get(key) ?? 0) + r.count);
  }
  return [...merged.entries()]
    .map(([source, count]) => ({ source, count }))
    .sort((a, b) => b.count - a.count || a.source.localeCompare(b.source));
}

/** Accent share (percent, 100 down to 35) for the i-th of n segments, used with color-mix against the surface. */
export function tintPercent(index: number, count: number): number {
  if (count <= 1) return 100;
  return Math.round(100 - (index / (count - 1)) * 65);
}

export interface FunnelShape {
  /** SVG polygon `points` per segment, laid out left to right. */
  points: string[];
}

/**
 * Horizontal funnel: equal-width trapezoids side by side, centred on the middle line, tapering continuously.
 * A segment's height scales with sqrt(count / largest) (so one huge stage does not flatten the rest) and is never
 * below `minRatio` of the full height. Each boundary between segments takes the average of its two neighbours, so a
 * segment starts exactly as tall as the previous one ends; the last one narrows to 70% at the far edge.
 */
export function funnelShape(counts: readonly number[], width: number, height: number, gap = 4, minRatio = 0.3): FunnelShape {
  const n = counts.length;
  if (n === 0) return { points: [] };
  const max = Math.max(...counts, 1);
  const h = counts.map((c) => Math.max(Math.sqrt(Math.max(c, 0) / max), minRatio) * height);
  const edges = Array.from({ length: n + 1 }, (_, i) => (i === 0 ? h[0]! : i === n ? h[n - 1]! * 0.7 : (h[i - 1]! + h[i]!) / 2));
  const segW = (width - gap * (n - 1)) / n;
  const mid = height / 2;
  const f = (v: number) => Number(v.toFixed(2));
  const points = counts.map((_, i) => {
    const x0 = i * (segW + gap);
    const x1 = x0 + segW;
    const hl = edges[i]!;
    const hr = edges[i + 1]!;
    return `${f(x0)},${f(mid - hl / 2)} ${f(x1)},${f(mid - hr / 2)} ${f(x1)},${f(mid + hr / 2)} ${f(x0)},${f(mid + hl / 2)}`;
  });
  return { points };
}

/** Line and filled-area paths for a sparkline in a `width` x `height` box. A flat series is drawn along the middle. */
export function sparklinePaths(values: readonly number[], width: number, height: number, pad = 2): { line: string; area: string } {
  if (values.length === 0) return { line: '', area: '' };
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min;
  const step = values.length > 1 ? width / (values.length - 1) : 0;
  const f = (v: number) => Number(v.toFixed(2));
  const pts = values.map((v, i) => {
    const y = span === 0 ? height / 2 : pad + (1 - (v - min) / span) * (height - pad * 2);
    return [f(i * step), f(y)] as const;
  });
  const line = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x},${y}`).join(' ');
  const area = `${line} L${f((values.length - 1) * step)},${height} L0,${height} Z`;
  return { line, area };
}

/** Donut slices as stroke-dasharray pieces on a circle of circumference 100. Slices are separated by a small gap. */
export function donutSlices(counts: readonly number[], gap = 0.8): { length: number; offset: number }[] {
  const total = counts.reduce((s, c) => s + c, 0);
  if (total <= 0) return [];
  const g = counts.filter((c) => c > 0).length > 1 ? gap : 0;
  let acc = 0;
  return counts.map((c) => {
    const share = (c / total) * 100;
    const slice = { length: Math.max(share - g, 0), offset: -acc };
    acc += share;
    return slice;
  });
}
