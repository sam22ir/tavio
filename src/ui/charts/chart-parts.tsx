import type { TooltipContentProps } from 'recharts';
import { Card } from '@/ui/primitives/card';
import { cn } from '@/ui/lib/cn';

/** Series colours come from the theme: the accent and a lighter tint of it. */
export const SERIES_COLOR = {
  accent: 'var(--accent)',
  accentSoft: 'color-mix(in srgb, var(--accent) 38%, var(--surface))',
} as const;

export const GRID_STROKE = 'var(--border)';
export const TICK = { fill: 'var(--muted)', fontSize: 12 } as const;
export const CHART_HEIGHT = 'h-60';

/** Small legend for a panel header: an optional caption, then one colour dot and label per series. */
export function ChartLegend({ caption, items }: { caption?: string; items: { label: string; color: string }[] }) {
  return (
    <div className="flex flex-wrap items-center justify-start gap-x-4 sm:justify-end gap-y-1 text-xs text-muted">
      {caption ? <span>{caption}</span> : null}
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="size-2.5 rounded-full" style={{ background: i.color }} />
          {i.label}
        </span>
      ))}
    </div>
  );
}

/** "No data yet": about 120px tall on phones, the full chart height from lg up so side-by-side cards match. */
export function EmptyChart({ label, compact = false }: { label: string; compact?: boolean }) {
  return (
    <p className={`flex items-center justify-center text-sm text-muted ${compact ? 'h-20' : 'h-30 lg:h-60'}`}>{label}</p>
  );
}

/**
 * Chart card in the Panel look. Below sm the legend row sits under the title; from sm up the title is at the
 * start and the legend at the end.
 */
export function ChartPanel({
  title,
  legend,
  className = '',
  children,
}: {
  title: string;
  legend?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Card className={cn('min-w-0 gap-4 p-5', className)}>
      <header className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        {legend}
      </header>
      {children}
    </Card>
  );
}

/**
 * Wraps a drawn chart: the svg is hidden from assistive tech and the numbers are repeated in a visually hidden table.
 * The plot is laid out left to right (recharts anchors tick text by direction); RTL is done with reversed / orientation.
 */
export function ChartFrame({
  title,
  columns,
  rows,
  children,
}: {
  title: string;
  columns: string[];
  rows: { label: string; values: string[] }[];
  children: React.ReactNode;
}) {
  return (
    <figure className="m-0 min-w-0">
      <div aria-hidden="true" dir="ltr" className={`${CHART_HEIGHT} w-full min-w-0`}>
        {children}
      </div>
      <table className="sr-only">
        <caption>{title}</caption>
        <thead>
          <tr>
            <th scope="col" />
            {columns.map((c) => (
              <th key={c} scope="col">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label}>
              <th scope="row">{r.label}</th>
              {r.values.map((v, i) => (
                <td key={columns[i]}>{v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

/** Tooltip card: the category label, then one row per series with its colour dot and value. */
export function makeTooltip(rtl: boolean, format: (value: number) => string) {
  return function ChartTooltip({ active, payload, label }: TooltipContentProps) {
    if (!active || !payload?.length) return null;
    return (
      <div dir={rtl ? 'rtl' : 'ltr'} className="rounded-xl bg-surface px-3 py-2 text-xs shadow-lg ring-1 ring-black/5">
        <div className="mb-1 font-medium">{String(label)}</div>
        {payload.map((p) => (
          <div key={String(p.dataKey)} className="flex items-center gap-2">
            <span aria-hidden="true" className="size-2 rounded-full" style={{ background: p.color ?? p.payload?.fill }} />
            <span className="text-muted">{p.name}</span>
            <span className="ms-auto ps-3 font-semibold tabular-nums">{format(Number(p.value))}</span>
          </div>
        ))}
      </div>
    );
  };
}
