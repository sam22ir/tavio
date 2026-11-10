import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { cn } from '@/ui/lib/cn';
import { TINT, type Tint } from '@/ui/blocks/tint';

export interface StatTrend {
  direction: 'up' | 'down';
  /** Visible text, e.g. "8%". */
  text: string;
  /** Full sentence for assistive tech and the tooltip, e.g. "Up 8% vs last week". */
  label: string;
}

const PROGRESS_TONE = {
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
} as const;

/**
 * Dashboard KPI card: small icon chip + muted label (trend badge or count pill at the end), a big value, a muted
 * sub-line, then either a sparkline beside the value or a thin progress bar along the bottom.
 */
export function StatCard({
  label,
  value,
  sub,
  icon: Icon,
  tint = 'neutral',
  valueTone,
  trend,
  pill,
  href,
  visual,
  progress,
}: {
  label: string;
  value: string;
  sub?: string;
  icon: LucideIcon;
  tint?: Tint;
  valueTone?: 'danger';
  trend?: StatTrend | null;
  pill?: string;
  href?: string;
  /** Sparkline or similar, drawn at the end of the value row. */
  visual?: React.ReactNode;
  /** Thin bar along the bottom: `value` between 0 and 1. */
  progress?: { value: number; tone: keyof typeof PROGRESS_TONE } | null;
}) {
  const body = (
    <>
      <div className="flex items-center gap-2 sm:gap-2.5">
        <span aria-hidden="true" className={cn('hidden size-8 shrink-0 items-center justify-center rounded-lg sm:flex', TINT[tint])}>
          <Icon className="size-4" />
        </span>
        <span className="min-w-0 flex-1 truncate text-sm text-muted" title={label}>
          {label}
        </span>
        {trend ? (
          <span
            title={trend.label}
            className={cn(
              'inline-flex shrink-0 items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums',
              trend.direction === 'up' ? TINT.success : TINT.danger,
            )}
          >
            {trend.direction === 'up' ? <ArrowUp aria-hidden="true" className="size-3" /> : <ArrowDown aria-hidden="true" className="size-3" />}
            <span aria-hidden="true">{trend.text}</span>
            <span className="sr-only">{trend.label}</span>
          </span>
        ) : pill ? (
          <span className="inline-flex shrink-0 items-center rounded-full bg-default px-2 py-0.5 text-xs font-medium tabular-nums text-muted">
            {pill}
          </span>
        ) : null}
      </div>
      <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
        <div className="flex min-w-0 flex-col gap-1">
          <span className={cn('truncate text-2xl font-semibold sm:text-3xl tracking-tight tabular-nums', valueTone === 'danger' && 'text-danger')}>
            {value}
          </span>
          <span className="min-h-4 text-xs text-muted">{sub}</span>
        </div>
        {visual ? <div className="hidden w-24 shrink-0 sm:block sm:w-28">{visual}</div> : null}
      </div>
      {progress ? (
        <span aria-hidden="true" className="h-1.5 w-full overflow-hidden rounded-full bg-default">
          <span
            className={cn('block h-full rounded-full', PROGRESS_TONE[progress.tone])}
            style={{ width: `${Math.round(Math.min(Math.max(progress.value, 0), 1) * 100)}%` }}
          />
        </span>
      ) : null}
    </>
  );
  const cls = 'app-panel flex min-w-0 flex-col justify-between gap-2 p-3 sm:gap-3 sm:p-5';
  return href ? (
    <Link href={href} className={`${cls} transition-shadow hover:shadow-md`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}
