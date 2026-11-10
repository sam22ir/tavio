import { useId } from 'react';
import { sparklinePaths } from '@/core/dashboard/dashboard-helpers';

/** Thin accent line with a soft gradient fill, no axes. Decorative: the card text carries the numbers. */
export function Sparkline({ values, rtl = false }: { values: number[]; rtl?: boolean }) {
  const id = `spark-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  if (values.every((v) => v === 0)) return null;
  const ordered = rtl ? [...values].reverse() : values;
  const { line, area } = sparklinePaths(ordered, 100, 36);
  if (!line) return null;
  return (
    <div aria-hidden="true" dir="ltr" className="h-10 w-full">
      <svg viewBox="0 0 100 36" preserveAspectRatio="none" className="size-full overflow-visible">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.22} />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <path d={area} fill={`url(#${id})`} />
        <path d={line} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}
