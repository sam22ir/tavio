import { funnelShape, tintPercent } from '@/core/dashboard/dashboard-helpers';

/** Colour of the i-th of n segments: the accent fading towards the surface. Shared with the legend dots. */
export function accentTint(index: number, count: number): string {
  return `color-mix(in srgb, var(--accent) ${tintPercent(index, count)}%, var(--surface))`;
}

/**
 * Horizontal funnel: stacked trapezoid segments in accent tints, first stage at the start side.
 * Decorative (aria-hidden); the legend rows below it carry the numbers.
 */
export function FunnelChart({ counts, rtl }: { counts: number[]; rtl: boolean }) {
  const { points } = funnelShape(counts, 600, 160, 4);
  return (
    <div aria-hidden="true" dir="ltr" className="h-36 w-full min-w-0 sm:h-40">
      <svg viewBox="0 0 600 160" preserveAspectRatio="none" className="size-full" style={rtl ? { transform: 'scaleX(-1)' } : undefined}>
        {points.map((p, i) => (
          <polygon key={p} points={p} fill={accentTint(i, points.length)} strokeLinejoin="round" />
        ))}
      </svg>
    </div>
  );
}
