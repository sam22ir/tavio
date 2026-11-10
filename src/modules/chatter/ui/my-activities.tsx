import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { CalendarClock } from 'lucide-react';
import { DashPanel } from '@/ui/blocks/dash-panel';
import { ListRow, SquareAvatar } from '@/ui/blocks/list-row';
import { StatusChip } from '@/ui/blocks/tint';
import type { OpenActivity } from '../service';
import { todayIso } from '../service';
import { entityPath } from './entity-path';
import {
  ACTIVITY_FILTERS,
  deadlineTone,
  matchesActivityFilter,
  type ActivityFilter,
} from './activity-filter';

export { parseActivityFilter, type ActivityFilter } from './activity-filter';

// Server component. `rows` are the current user's open activities (the caller loads them), overdue
// first. `filter` narrows the list by due date; the filter links point to `basePath?activities=<filter>`.
export async function MyActivities({
  rows,
  limit = 10,
  filter = 'all',
  basePath,
  viewAll,
}: {
  rows: OpenActivity[];
  limit?: number;
  filter?: ActivityFilter;
  basePath: string;
  /** Optional "view all" link shown beside the heading. */
  viewAll?: { href: string; label: string };
}) {
  const t = await getTranslations('chatter.activity');
  const tt = await getTranslations('chatter.type');
  const today = todayIso();

  const counts: Record<ActivityFilter, number> = {
    all: rows.length,
    today: rows.filter((r) => matchesActivityFilter('today', r.dueDate, today)).length,
    overdue: rows.filter((r) => matchesActivityFilter('overdue', r.dueDate, today)).length,
    planned: rows.filter((r) => matchesActivityFilter('planned', r.dueDate, today)).length,
  };

  // Overdue first; the query already orders by due date, so a stable sort keeps that order within each group.
  const sorted = rows
    .filter((r) => matchesActivityFilter(filter, r.dueDate, today))
    .sort((a, b) => Number(b.dueDate < today) - Number(a.dueDate < today))
    .slice(0, limit);

  return (
    <DashPanel
      title={t('myActivities')}
      end={
        viewAll ? (
          <Link href={viewAll.href} className="text-xs font-medium text-accent hover:underline">
            {viewAll.label}
          </Link>
        ) : undefined
      }
    >
      <nav aria-label={t('filters.label')} className="flex flex-wrap gap-1.5">
        {ACTIVITY_FILTERS.map((f) => (
          <Link
            key={f}
            href={`${basePath}?activities=${f}`}
            aria-current={f === filter ? 'page' : undefined}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-xs transition-colors ${
              f === filter ? 'bg-accent font-medium text-accent-foreground' : 'bg-default text-muted hover:bg-default/70'
            }`}
          >
            {t(`filters.${f}`)}
            <span className="tabular-nums">{counts[f]}</span>
          </Link>
        ))}
      </nav>

      {sorted.length === 0 ? (
        <p className="py-2 text-sm text-muted">{t('noActivities')}</p>
      ) : (
        <ul className="flex flex-col">
          {sorted.map((r) => {
            const tone = deadlineTone(r.dueDate, today);
            return (
              <ListRow
                key={r.id}
                href={entityPath(r.entity, r.recordId) ?? undefined}
                avatar={<SquareAvatar icon={CalendarClock} tint={tone === 'overdue' ? 'danger' : tone === 'today' ? 'warning' : 'neutral'} />}
                title={r.summary}
                subtitle={tt(r.typeName)}
                end={
                  tone === 'planned' ? (
                    <span className="text-xs text-muted">{t('dueOn', { date: r.dueDate })}</span>
                  ) : (
                    <>
                      <StatusChip tint={tone === 'overdue' ? 'danger' : 'warning'}>
                        {tone === 'overdue' ? t('overdue') : t('dueToday')}
                      </StatusChip>
                      <span className="text-xs text-muted">{r.dueDate}</span>
                    </>
                  )
                }
              />
            );
          })}
        </ul>
      )}
    </DashPanel>
  );
}
