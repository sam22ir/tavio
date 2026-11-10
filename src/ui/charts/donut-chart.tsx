import { donutSlices } from '@/core/dashboard/dashboard-helpers';

/** Donut of slices with a centre label. Decorative (aria-hidden); the legend rows carry the numbers. */
export function DonutChart({
  slices,
  centerValue,
  centerLabel,
  rtl,
}: {
  slices: { count: number; color: string }[];
  centerValue: string;
  centerLabel: string;
  rtl: boolean;
}) {
  const parts = donutSlices(slices.map((s) => s.count));
  return (
    <div aria-hidden="true" dir="ltr" className="relative mx-auto size-40 shrink-0">
      <svg viewBox="0 0 42 42" className="size-full" style={{ transform: rtl ? 'rotate(-90deg) scaleY(-1)' : 'rotate(-90deg)' }}>
        <circle cx="21" cy="21" r="15.9155" fill="none" stroke="var(--default)" strokeWidth="5" />
        {parts.map((p, i) =>
          slices[i] && slices[i].count > 0 ? (
            <circle
              key={i}
              cx="21"
              cy="21"
              r="15.9155"
              fill="none"
              stroke={slices[i].color}
              strokeWidth="5"
              pathLength={100}
              strokeDasharray={`${p.length} ${100 - p.length}`}
              strokeDashoffset={p.offset}
            />
          ) : null,
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-semibold tabular-nums">{centerValue}</span>
        <span className="text-xs text-muted">{centerLabel}</span>
      </div>
    </div>
  );
}
