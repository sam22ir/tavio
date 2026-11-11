import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { Chip } from '@heroui/react';
import { cn } from '@/ui/lib/cn';
import { TINT, type Tint } from '@/ui/blocks/tint';
import { Avatar, AvatarFallback } from '@/ui/primitives/avatar';
import { Card } from '@/ui/primitives/card';
import { Meter } from '@/ui/primitives/progress';

export interface StatTrend {
  direction: 'up' | 'down';
  /** Visible text, e.g. "8%". */
  text: string;
  /** Full sentence for assistive tech and the tooltip, e.g. "Up 8% vs last week". */
  label: string;
}

type ProgressTone = 'success' | 'warning' | 'danger';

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
  progress?: { value: number; tone: ProgressTone } | null;
}) {
  const body = (
    <>
      <div className="flex items-center gap-2 sm:gap-2.5">
        <Avatar aria-hidden="true" size="sm" className="hidden size-8 rounded-lg sm:flex">
          <AvatarFallback className={cn('rounded-lg', TINT[tint])}>
            <Icon className="size-4" />
          </AvatarFallback>
        </Avatar>
        <span className="min-w-0 flex-1 truncate text-sm text-muted" title={label}>
          {label}
        </span>
        {trend ? (
          <Chip title={trend.label} color={trend.direction === 'up' ? 'success' : 'danger'} variant="soft" className="rounded-full px-2 py-0.5 tabular-nums">
            {trend.direction === 'up' ? <ArrowUp aria-hidden="true" className="size-3" /> : <ArrowDown aria-hidden="true" className="size-3" />}
            <span aria-hidden="true">{trend.text}</span>
            <span className="sr-only">{trend.label}</span>
          </Chip>
        ) : pill ? (
          <Chip color="default" variant="soft" className="rounded-full px-2 py-0.5 tabular-nums text-muted">
            {pill}
          </Chip>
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
        <Meter
          aria-label={label}
          color={progress.tone}
          value={Math.round(Math.min(Math.max(progress.value, 0), 1) * 100)}
          trackClassName="h-1.5 rounded-full"
          fillClassName="rounded-full"
        />
      ) : null}
    </>
  );
  const cls = 'min-w-0 justify-between gap-2 p-3 sm:gap-3 sm:p-5';
  return href ? (
    <Link href={href} className="group flex min-w-0 flex-col rounded-[24px]">
      <Card className={cn(cls, 'flex-1 transition-shadow group-hover:shadow-md')}>{body}</Card>
    </Link>
  ) : (
    <Card className={cls}>{body}</Card>
  );
}
