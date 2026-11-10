import { EmptyChart } from './chart-parts';

export interface StageDatum {
  name: string;
  count: number;
}

/**
 * Open leads per stage as plain rows: name, a bar scaled to the largest stage, count and share.
 * Rows run in pipeline order, in two columns from lg up (first half, then second half).
 */
export function StageChart({
  title,
  stages,
  locale,
  emptyLabel,
}: {
  title: string;
  stages: StageDatum[];
  locale: string;
  emptyLabel: string;
}) {
  const nf = new Intl.NumberFormat(locale);
  const pct = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 });
  const total = stages.reduce((sum, s) => sum + s.count, 0);
  if (total === 0) return <EmptyChart label={emptyLabel} compact />;

  const max = Math.max(...stages.map((s) => s.count), 1);
  const half = Math.ceil(stages.length / 2);
  const columns = [stages.slice(0, half), stages.slice(half)].filter((c) => c.length > 0);

  return (
    <div role="group" aria-label={title} className="grid min-w-0 gap-x-10 gap-y-2.5 lg:grid-cols-2">
      {columns.map((rows) => (
        <ul key={rows[0]?.name} className="flex min-w-0 flex-col gap-2.5 text-sm">
          {rows.map((s) => (
            <li
              key={s.name}
              className="grid grid-cols-[minmax(0,1fr)_auto_2.75rem] items-center gap-x-3 gap-y-1.5 sm:grid-cols-[13rem_minmax(0,1fr)_auto_3rem]"
            >
              <span className="truncate" title={s.name}>
                {s.name}
              </span>
              <span aria-hidden="true" className="order-last col-span-full h-2 overflow-hidden rounded-full bg-default sm:order-none sm:col-span-1">
                <span
                  className="block h-full rounded-full bg-accent"
                  style={{ width: `${Math.max((s.count / max) * 100, s.count > 0 ? 4 : 0)}%` }}
                />
              </span>
              <span className="min-w-6 text-end font-semibold tabular-nums">{nf.format(s.count)}</span>
              <span className="text-end text-xs text-muted tabular-nums">{pct.format(s.count / total)}</span>
            </li>
          ))}
        </ul>
      ))}
    </div>
  );
}
