export interface LegendItem {
  key: string;
  label: string;
  /** Formatted value, e.g. a count. */
  value: string;
  /** Formatted share, e.g. "42%". */
  pct: string;
  color: string;
}

/** Legend as rows: colour dot, label, bold value, muted share. */
export function LegendRows({ items }: { items: LegendItem[] }) {
  return (
    <ul className="flex min-w-0 flex-col divide-y divide-separator text-sm">
      {items.map((i) => (
        <li key={i.key} className="flex items-center gap-3 py-2">
          <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ background: i.color }} />
          <span className="min-w-0 flex-1 truncate" title={i.label}>
            {i.label}
          </span>
          <span className="font-semibold tabular-nums">{i.value}</span>
          <span className="w-11 text-end text-xs text-muted tabular-nums">{i.pct}</span>
        </li>
      ))}
    </ul>
  );
}
