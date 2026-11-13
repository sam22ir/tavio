import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { AlertTriangle, CalendarClock, ListTodo, Target, Wallet } from 'lucide-react';
import type { Locale } from '@/i18n/routing';
import { formatDzd } from '@/core/money';
import { FeedRow, Panel } from '@/ui/blocks/feed';
import { KpiTile } from '@/ui/blocks/kpi-tile';
import { StatusChip } from '@/ui/blocks/tint';
import { Skeleton } from '@/ui/primitives/skeleton';
import { loadShell } from '@/ui/shell/load-shell';
import { stageLabel } from '@/modules/crm/stage-names';
import { MyActivities } from '@/modules/chatter/ui/my-activities';
import type { ActivityFilter } from '@/modules/chatter/ui/activity-filter';
import { loadDashboardData } from './_data';

// Each block below is an async server component rendered inside its own <Suspense>, so the page shell streams
// first and the blocks fill in when the shared dashboard transaction (loadDashboardData) resolves.

export async function Greeting({ locale }: { locale: Locale }) {
  const t = await getTranslations('shell.dashboard');
  const { name } = await loadDashboardData(locale);
  return <h1 className="text-3xl font-light tracking-tight md:text-4xl">{t('hello', { name })}</h1>;
}

export function GreetingSkeleton() {
  return <Skeleton className="h-9 w-64 md:h-10" />;
}

export async function KpiTiles({ locale }: { locale: Locale }) {
  const t = await getTranslations('shell.dashboard');
  const shell = await loadShell(locale);
  const { kpis } = await loadDashboardData(locale);
  const creditOn = shell.enabledModules.has('credit_sales');
  const crmOn = shell.enabledModules.has('crm');
  const money = (c: bigint) => formatDzd(c, locale);
  const tiles = [
    ...(creditOn
      ? [
          <KpiTile
            key="due"
            label={t('kpi.dueToday')}
            value={String(kpis.dueTodayCount)}
            hint={money(kpis.dueTodayCents)}
            icon={CalendarClock}
            tint="info"
            href={`/${locale}/credit/overdue`}
          />,
          <KpiTile
            key="overdue"
            label={t('kpi.overdue')}
            value={String(kpis.overdueCount)}
            hint={money(kpis.overdueCents)}
            icon={AlertTriangle}
            tint={kpis.overdueCount > 0 ? 'danger' : 'success'}
            href={`/${locale}/credit/overdue`}
          />,
          <KpiTile
            key="collected"
            label={t('kpi.collectedThisMonth')}
            value={money(kpis.collectedThisMonthCents)}
            icon={Wallet}
            tint="success"
          />,
        ]
      : []),
    ...(crmOn
      ? [<KpiTile key="leads" label={t('kpi.openLeads')} value={String(kpis.openLeads)} icon={Target} tint="violet" href={`/${locale}/crm`} />]
      : []),
    <KpiTile
      key="activities"
      label={t('pipeline.overdueActivities')}
      value={String(kpis.overdueActivities)}
      icon={ListTodo}
      tint={kpis.overdueActivities > 0 ? 'warning' : 'neutral'}
    />,
  ].slice(0, 4);
  return <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">{tiles}</div>;
}

export function KpiTilesSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4" aria-hidden="true">
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-[116px] rounded-2xl" />
      ))}
    </div>
  );
}

export async function NeedsYouBody({ locale, filter }: { locale: Locale; filter: ActivityFilter }) {
  const t = await getTranslations('shell.dashboard');
  const shell = await loadShell(locale);
  const { due, activities } = await loadDashboardData(locale);
  const creditOn = shell.enabledModules.has('credit_sales');
  const money = (c: bigint) => formatDzd(c, locale);
  return (
    <>
      {creditOn ? (
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">{t('lists.due')}</h3>
            <Link href={`/${locale}/credit/overdue`} className="text-xs font-medium text-accent hover:underline">
              {t('viewAll')}
            </Link>
          </div>
          {due.length === 0 ? (
            <p className="py-2 text-sm text-muted">{t('due.empty')}</p>
          ) : (
            <ul className="flex flex-col">
              {due.map((d) => (
                <FeedRow
                  key={`${d.contractId}-${d.seq}`}
                  href={`/${locale}/credit/contracts/${d.contractId}`}
                  icon={CalendarClock}
                  tint={d.daysLate > 0 ? 'danger' : 'info'}
                  title={d.contractReference}
                  subtitle={d.clientName}
                  meta={
                    <>
                      <span>{money(d.remainingCents)}</span>
                      {d.daysLate > 0 ? <StatusChip tint="danger">{t('due.late', { days: d.daysLate })}</StatusChip> : null}
                    </>
                  }
                />
              ))}
            </ul>
          )}
        </div>
      ) : null}
      <div className="min-w-0">
        <MyActivities rows={activities} limit={5} filter={filter} basePath={`/${locale}/dashboard`} />
      </div>
    </>
  );
}

export function PanelBodySkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-3" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-10 rounded-xl" />
      ))}
    </div>
  );
}

export async function PipelinePanel({ locale }: { locale: Locale }) {
  const t = await getTranslations('shell.dashboard');
  const { kpis } = await loadDashboardData(locale);
  return (
    <Panel title={t('pipeline.title')}>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCell label={t('pipeline.withoutActivity')} value={String(kpis.leads.openWithoutActivity)} danger={kpis.leads.openWithoutActivity > 0} />
        <StatCell label={t('pipeline.avgDays')} value={kpis.leads.avgDaysInStage.toFixed(1)} />
        <StatCell label={t('pipeline.wonThisMonth')} value={String(kpis.leads.wonThisMonth)} />
        <StatCell
          label={t('pipeline.conversion')}
          value={kpis.leads.conversionRate === null ? '—' : `${Math.round(kpis.leads.conversionRate * 100)}%`}
        />
      </div>
      <div className="flex flex-col gap-1">
        <h3 className="text-sm font-semibold">{t('pipeline.openByStage')}</h3>
        {kpis.leads.openByStage.length === 0 ? (
          <p className="py-2 text-sm text-muted">{t('pipeline.noStages')}</p>
        ) : (
          <ul className="flex flex-col gap-3 pt-1">
            {kpis.leads.openByStage.map((s) => {
              const max = Math.max(...kpis.leads.openByStage.map((x) => x.count), 1);
              return (
                <li key={s.stageId} className="flex flex-col gap-1.5 text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <span className="min-w-0 truncate">{stageLabel(s.name, locale)}</span>
                    <span className="shrink-0 font-semibold tabular-nums">{s.count}</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-default" aria-hidden="true">
                    <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max((s.count / max) * 100, s.count > 0 ? 6 : 0)}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Panel>
  );
}

function StatCell({ label, value, danger = false }: { label: string; value: string; danger?: boolean }) {
  return (
    <div className="flex flex-col gap-1 rounded-2xl bg-surface-secondary p-3 sm:p-4">
      <span className="text-xs text-muted">{label}</span>
      <span className={`text-2xl font-semibold tabular-nums ${danger ? 'text-danger' : ''}`}>{value}</span>
    </div>
  );
}
