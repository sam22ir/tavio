import Link from 'next/link';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';
import { CircleCheckBig, Clock, MapPin, Phone, Users, Wallet, ListTodo, type LucideIcon } from 'lucide-react';
import { routing, type Locale } from '@/i18n/routing';
import { withPageCtx } from '@/core/actions/page-ctx';
import { activityRecordNames } from '@/core/dashboard/activity-record-names';
import { myOpenActivities, todayIso, type OpenActivity } from '@/modules/chatter/service';
import { entityPath } from '@/modules/chatter/ui/entity-path';
import { ACTIVITY_FILTERS, DEADLINE_CLASS, parseActivityFilter, type ActivityFilter } from '@/modules/chatter/ui/activity-filter';
import { daysBetween, groupActivities } from '@/modules/chatter/ui/group-activities';
import { Panel } from '@/ui/blocks/feed';
import { StatusChip, TintIcon, type Tint } from '@/ui/blocks/tint';
import { cn } from '@/ui/lib/cn';
import { Card } from '@/ui/primitives/card';

// Same cap as the dashboard's "My activities" query (myOpenActivities clamps to 100).
const LIMIT = 100;

const TYPE_ICON: Record<string, { icon: LucideIcon; tint: Tint }> = {
  call: { icon: Phone, tint: 'info' },
  meeting: { icon: Users, tint: 'violet' },
  todo: { icon: ListTodo, tint: 'neutral' },
  payment_reminder: { icon: Wallet, tint: 'warning' },
  visit: { icon: MapPin, tint: 'success' },
};

const ENTITY_KEY: Record<string, 'lead' | 'contact' | 'contract'> = {
  'crm.lead': 'lead',
  'contacts.partner': 'contact',
  'credit_sales.contract': 'contract',
};

const GROUPS = ['overdue', 'today', 'upcoming'] as const;
type Group = (typeof GROUPS)[number];
const GROUP_OF_FILTER: Record<ActivityFilter, Group | null> = { all: null, overdue: 'overdue', today: 'today', planned: 'upcoming' };

export default async function TasksPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ filter?: string | string[] }>;
}) {
  const { locale: rawLocale } = await params;
  const { filter: rawFilter } = await searchParams;
  if (!hasLocale(routing.locales, rawLocale)) notFound();
  setRequestLocale(rawLocale);
  const locale = rawLocale as Locale;
  const filter = parseActivityFilter(typeof rawFilter === 'string' ? rawFilter : undefined);

  const t = await getTranslations('shell.tasks');
  const tType = await getTranslations('chatter.type');

  const { rows, names } = await withPageCtx(async (ctx) => {
    const rows = await myOpenActivities(ctx, LIMIT);
    return { rows, names: await activityRecordNames(ctx, rows) };
  });

  const today = todayIso();
  const grouped = groupActivities(rows, today);
  const dateFmt = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const formatDate = (iso: string) => dateFmt.format(new Date(`${iso}T00:00:00Z`));
  const visible = GROUPS.filter((g) => GROUP_OF_FILTER[filter] === null || GROUP_OF_FILTER[filter] === g);

  const filterCount = (f: ActivityFilter) => {
    const g = GROUP_OF_FILTER[f];
    return g ? grouped[g].length : rows.length;
  };

  const renderRow = (r: OpenActivity, group: Group) => {
    const type = TYPE_ICON[r.typeName] ?? { icon: Clock, tint: 'neutral' as Tint };
    const recordName = names.get(`${r.entity}:${r.recordId}`);
    // Name and link only when the user may read this record type (see activityRecordNames).
    const href = recordName ? entityPath(r.entity, r.recordId) : null;
    const entityKey = ENTITY_KEY[r.entity];
    const recordLabel = recordName ?? (entityKey ? t(`entity.${entityKey}`) : null);
    return (
      <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-2xl p-2">
        <TintIcon icon={type.icon} tint={type.tint} />
        <span className="flex min-w-[10rem] flex-1 flex-col gap-0.5">
          <span className="text-sm font-medium break-words">{r.summary}</span>
          <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-xs text-muted">
            <span>{tType.has(r.typeName) ? tType(r.typeName) : r.typeName}</span>
            {recordLabel ? (
              <>
                <span aria-hidden="true">·</span>
                {href ? (
                  <Link href={`/${locale}${href}`} className="min-w-0 truncate font-medium text-accent hover:underline">
                    {recordLabel}
                  </Link>
                ) : (
                  <span className="min-w-0 truncate">{recordLabel}</span>
                )}
              </>
            ) : null}
          </span>
        </span>
        <span className="ms-auto flex shrink-0 flex-wrap items-center gap-2 text-sm tabular-nums max-sm:w-full max-sm:justify-start max-sm:ps-[3.25rem]">
          {group === 'overdue' ? (
            <StatusChip tint="danger">{t('daysOverdue', { days: daysBetween(r.dueDate, today) })}</StatusChip>
          ) : group === 'today' ? (
            <StatusChip tint="warning">{t('dueToday')}</StatusChip>
          ) : null}
          <span className={cn('text-xs', group === 'overdue' ? DEADLINE_CLASS.overdue : 'text-muted')}>{t('dueOn', { date: formatDate(r.dueDate) })}</span>
        </span>
      </li>
    );
  };

  return (
    <section className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">{t('title')}</h1>
        <p className="text-sm text-muted">{t('subtitle')}</p>
      </header>

      <div className="grid grid-cols-3 gap-2 sm:max-w-md sm:gap-3">
        {GROUPS.map((g) => (
          <Card key={g} className="min-w-0 gap-0.5 rounded-2xl px-3 py-2.5">
            <span className="truncate text-xs text-muted">{t(`groups.${g}`)}</span>
            <span className={cn('text-2xl font-semibold tabular-nums', g === 'overdue' && grouped.overdue.length > 0 && 'text-danger')}>
              {grouped[g].length}
            </span>
          </Card>
        ))}
      </div>

      {rows.length === 0 ? (
        <Card className="items-center gap-3 px-6 py-12 text-center">
          <TintIcon icon={CircleCheckBig} tint="success" className="size-12" />
          <h2 className="text-lg font-semibold tracking-tight">{t('empty.title')}</h2>
          <p className="text-sm text-muted">{t('empty.body')}</p>
        </Card>
      ) : (
        <>
          <nav aria-label={t('filterLabel')} className="flex flex-wrap gap-2">
            {ACTIVITY_FILTERS.map((f) => (
              <Link
                key={f}
                href={f === 'all' ? `/${locale}/tasks` : `/${locale}/tasks?filter=${f}`}
                aria-current={f === filter ? 'page' : undefined}
                className={cn(
                  'inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm transition-colors',
                  f === filter ? 'bg-accent font-medium text-accent-foreground' : 'bg-surface text-muted hover:bg-default hover:text-foreground',
                )}
              >
                {t(`filters.${f}`)}
                <span className="tabular-nums">{filterCount(f)}</span>
              </Link>
            ))}
          </nav>

          {visible.map((g) => (
            <Panel key={g} title={t(`groups.${g}`)} count={String(grouped[g].length)}>
              {grouped[g].length === 0 ? (
                <p className="text-sm text-muted">{t(`emptyGroup.${g}`)}</p>
              ) : (
                <ul className="flex flex-col">{grouped[g].map((r) => renderRow(r, g))}</ul>
              )}
            </Panel>
          ))}
          {rows.length >= LIMIT ? <p className="text-xs text-muted">{t('cap', { count: LIMIT })}</p> : null}
        </>
      )}
    </section>
  );
}
