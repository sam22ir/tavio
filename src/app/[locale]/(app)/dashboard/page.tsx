import Link from 'next/link';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';
import { sql } from 'drizzle-orm';
import { AlertTriangle, CalendarClock, Clock, ListTodo, Target, Trophy, Wallet } from 'lucide-react';
import { routing, type Locale } from '@/i18n/routing';
import { withPageCtx } from '@/core/actions/page-ctx';
import { can } from '@/core/perms';
import { dashboardKpis } from '@/core/dashboard/kpis';
import { dueTodayAndOverdue } from '@/core/dashboard/due-list';
import { collectedMonthlySeries, leadsWeeklySeries } from '@/core/dashboard/series';
import { openLeadsBySource } from '@/core/dashboard/lead-breakdown';
import { OTHER_KEY, ageDays, capSegments, initials, shareOf, trendPct, type Segment } from '@/core/dashboard/dashboard-helpers';
import { enabledModules } from '@/core/tenancy/service';
import { formatDzd } from '@/core/money';
import { loadShell } from '@/ui/shell/load-shell';
import { AppTiles } from '@/ui/shell/app-tiles';
import { AssistantPanel } from '@/ui/blocks/assistant-panel';
import { DashPanel } from '@/ui/blocks/dash-panel';
import { ListRow, SquareAvatar } from '@/ui/blocks/list-row';
import { StatCard, type StatTrend } from '@/ui/blocks/stat-card';
import { StatusChip } from '@/ui/blocks/tint';
import { AreaChart } from '@/ui/charts/area-chart';
import { ChartLegend, SERIES_COLOR } from '@/ui/charts/chart-parts';
import { DonutChart } from '@/ui/charts/donut-chart';
import { FunnelChart, accentTint } from '@/ui/charts/funnel-chart';
import { GroupedBarChart } from '@/ui/charts/grouped-bar-chart';
import { LegendRows } from '@/ui/charts/legend-rows';
import { Sparkline } from '@/ui/charts/sparkline';
import { stageLabel } from '@/modules/crm/stage-names';
import { listLeads, type LeadRow } from '@/modules/crm/service';
import { myOpenActivities } from '@/modules/chatter/service';
import { MyActivities } from '@/modules/chatter/ui/my-activities';
import { parseActivityFilter } from '@/modules/chatter/ui/activity-filter';
import { companyIsDemo, homeCompanyOf } from '@/core/tenancy/service';
import { SampleDataBanner } from '@/core/demo/sample-data-banner';
import { GettingStartedChecklist } from '@/core/demo/getting-started-checklist';
import { tenantForUser } from '@/core/tenancy/tenant-access';

/** Grid classes by card count: two columns from phone up, three on desktop for 3 and 6 cards, four for 4. */
const CARD_GRID: Record<number, string> = {
  1: 'grid-cols-1',
  2: 'grid-cols-2',
  3: 'grid-cols-2 lg:grid-cols-3',
  4: 'grid-cols-2 xl:grid-cols-4',
  6: 'grid-cols-2 lg:grid-cols-3',
};

export default async function DashboardPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ activities?: string | string[] }>;
}) {
  const { locale: rawLocale } = await params;
  const { activities: rawFilter } = await searchParams;
  if (!hasLocale(routing.locales, rawLocale)) notFound();
  setRequestLocale(rawLocale);
  const locale = rawLocale as Locale;

  const shell = await loadShell(locale);
  const t = await getTranslations('shell.dashboard');
  const tPillar = await getTranslations('shell.pillars');
  const tAll = await getTranslations();
  const modules = new Set(await enabledModules(shell.active.id));
  const creditOn = modules.has('credit_sales');
  const crmOn = modules.has('crm');

  const tenant = await tenantForUser({ locale, companyId: shell.active.id });
  const demo = await companyIsDemo(shell.active.id);
  const home = demo && tenant.ok ? await homeCompanyOf(tenant.value.userId) : null;

  const { name, kpis, due, activities, weekly, monthly, sources, recent, leadsOn } = await withPageCtx(async (ctx) => {
    // users is not readable by the app role; member_directory is the tenant-scoped view of members.
    const [member] = await ctx.tx
      .select({ name: sql<string>`member_directory.name` })
      .from(sql`member_directory`)
      .where(sql`member_directory.user_id = ${ctx.userId} and member_directory.company_id = ${ctx.companyId}`);
    // Every lead query below goes through the crm visibility scope; without crm.lead.read the lead cards and panels are hidden.
    const leadsOn = crmOn && can(ctx.perms, 'crm.lead.read');
    const recentLeads = leadsOn ? await listLeads(ctx, { page: 1, pageSize: 5, filters: {}, sort: 'createdAt', dir: 'desc' }) : null;
    return {
      name: displayName(member?.name?.trim() || shell.email.split('@')[0] || shell.email, locale),
      kpis: await dashboardKpis(ctx),
      due: creditOn ? await dueTodayAndOverdue(ctx, 5) : [],
      activities: await myOpenActivities(ctx, 100),
      weekly: leadsOn ? await leadsWeeklySeries(ctx) : [],
      monthly: creditOn ? await collectedMonthlySeries(ctx) : [],
      sources: leadsOn ? await openLeadsBySource(ctx) : [],
      recent: recentLeads?.ok ? recentLeads.value.rows : [],
      leadsOn,
    };
  });

  const now = new Date();
  const dateLabel = new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(now);
  const money = (c: bigint) => formatDzd(c, locale);
  const nf = new Intl.NumberFormat(locale);
  const pct = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 });
  const rtl = locale === 'ar';
  const weekFmt = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const monthFmt = new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' });
  const weeklyData = weekly.map((w) => ({ label: weekFmt.format(new Date(`${w.week}T00:00:00Z`)), created: w.created, won: w.won }));
  const monthlyData = monthly.map((m) => ({ label: monthFmt.format(new Date(`${m.month}-01T00:00:00Z`)), value: Number(m.collectedCents) / 100 }));
  const activityFilter = parseActivityFilter(typeof rawFilter === 'string' ? rawFilter : undefined);
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const ageLabel = (created: Date) => {
    const days = ageDays(created, now);
    if (days === 0) return t('recent.justNow');
    if (days < 30) return relative.format(-days, 'day');
    if (days < 365) return relative.format(-Math.floor(days / 30), 'month');
    return relative.format(-Math.floor(days / 365), 'year');
  };

  const trendOf = (current: number | undefined, previous: number | undefined, period: 'week' | 'month'): StatTrend | null => {
    const change = trendPct(current ?? 0, previous ?? 0);
    if (change === null) return null;
    const direction = change >= 0 ? 'up' : 'down';
    const text = pct.format(Math.abs(change) / 100);
    return { direction, text, label: t('kpi.trend', { direction, pct: text, period }) };
  };

  const hasAssistant = shell.apps.some((a) => a.id === 'ai_features');
  const lead = kpis.leads;
  const withoutShare = shareOf(lead.openWithoutActivity, kpis.openLeads);
  const monthLast = monthlyData.at(-1)?.value;
  const cards = [
    ...(leadsOn
      ? [
          <StatCard
            key="leads"
            label={t('kpi.openLeads')}
            value={nf.format(kpis.openLeads)}
            sub={kpis.openLeads > 0 ? t('kpi.avgDaysSub', { days: new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(lead.avgDaysInStage) }) : undefined}
            icon={Target}
            trend={trendOf(weekly.at(-1)?.created, weekly.at(-2)?.created, 'week')}
            visual={<Sparkline values={weekly.map((w) => w.created)} rtl={rtl} />}
            href={`/${locale}/crm`}
          />,
          <StatCard
            key="won"
            label={t('pipeline.wonThisMonth')}
            value={nf.format(lead.wonThisMonth)}
            sub={
              lead.conversionRate === null
                ? t('kpi.wonSubNoRate')
                : t('kpi.wonSub', { created: nf.format(lead.createdThisMonth), rate: pct.format(lead.conversionRate) })
            }
            icon={Trophy}
            progress={lead.conversionRate === null ? null : { value: lead.conversionRate, tone: 'success' }}
          />,
          <StatCard
            key="without"
            label={t('pipeline.withoutActivity')}
            value={nf.format(lead.openWithoutActivity)}
            sub={kpis.openLeads > 0 ? t('kpi.withoutActivitySub', { share: pct.format(withoutShare), open: nf.format(kpis.openLeads) }) : undefined}
            icon={Clock}
            tint={lead.openWithoutActivity > 0 ? 'warning' : 'neutral'}
            progress={kpis.openLeads > 0 ? { value: withoutShare, tone: withoutShare >= 0.5 ? 'danger' : lead.openWithoutActivity > 0 ? 'warning' : 'success' } : null}
            href={`/${locale}/crm`}
          />,
        ]
      : []),
    ...(creditOn
      ? [
          <StatCard
            key="collected"
            label={t('kpi.collectedThisMonth')}
            value={money(kpis.collectedThisMonthCents)}
            sub={t('kpi.activeContractsSub', { count: kpis.activeContracts })}
            icon={Wallet}
            trend={trendOf(monthLast, monthlyData.at(-2)?.value, 'month')}
            visual={<Sparkline values={monthlyData.map((m) => m.value)} rtl={rtl} />}
          />,
          <StatCard
            key="due"
            label={t('kpi.dueToday')}
            value={nf.format(kpis.dueTodayCount)}
            sub={money(kpis.dueTodayCents)}
            icon={CalendarClock}
            href={`/${locale}/credit/overdue`}
          />,
          <StatCard
            key="overdue"
            label={t('kpi.overdueInstallments')}
            value={nf.format(kpis.overdueCount)}
            valueTone={kpis.overdueCount > 0 ? 'danger' : undefined}
            sub={money(kpis.overdueCents)}
            icon={AlertTriangle}
            tint={kpis.overdueCount > 0 ? 'danger' : 'neutral'}
            href={`/${locale}/credit/overdue`}
          />,
        ]
      : []),
    ...(showActivitiesCard(leadsOn, creditOn)
      ? [
          <StatCard
            key="activities"
            label={t('pipeline.overdueActivities')}
            value={nf.format(kpis.overdueActivities)}
            valueTone={kpis.overdueActivities > 0 ? 'danger' : undefined}
            icon={ListTodo}
            tint={kpis.overdueActivities > 0 ? 'warning' : 'neutral'}
            href={`/${locale}/tasks`}
          />,
        ]
      : []),
  ];
  const gridCols = CARD_GRID[cards.length] ?? CARD_GRID[3];

  // Pipeline funnel: open leads per stage that has leads, the smallest folded into "Other" above 7 segments.
  const stageSegments: Segment[] = lead.openByStage.map((s) => ({ key: s.stageId, label: stageLabel(s.name, locale), count: s.count }));
  const funnel = capSegments(stageSegments, t('funnel.other'), 7);
  const funnelTotal = funnel.reduce((sum, s) => sum + s.count, 0);
  const funnelGrouped = funnel.some((s) => s.key === OTHER_KEY);
  const sourceTotal = sources.reduce((sum, s) => sum + s.count, 0);
  const sourceLabel = (source: string) => (tAll.has(`crm.options.source.${source}`) ? tAll(`crm.options.source.${source}`) : source);

  const dueNode = creditOn ? (
    <DashPanel
      title={t('lists.due')}
      end={
        <Link href={`/${locale}/credit/overdue`} className="text-xs font-medium text-accent hover:underline">
          {t('viewAll')}
        </Link>
      }
    >
      {due.length === 0 ? (
        <p className="py-2 text-sm text-muted">{t('due.empty')}</p>
      ) : (
        <ul className="flex flex-col">
          {due.map((d) => (
            <ListRow
              key={`${d.contractId}-${d.seq}`}
              href={`/${locale}/credit/contracts/${d.contractId}`}
              avatar={<SquareAvatar icon={CalendarClock} tint={d.daysLate > 0 ? 'danger' : 'info'} />}
              title={d.contractReference}
              subtitle={d.clientName}
              end={
                <>
                  <span className="font-semibold">{money(d.remainingCents)}</span>
                  {d.daysLate > 0 ? <StatusChip tint="danger">{t('due.late', { days: d.daysLate })}</StatusChip> : null}
                </>
              }
            />
          ))}
        </ul>
      )}
    </DashPanel>
  ) : null;
  const assistantNode = hasAssistant ? (
    <AssistantPanel
      href={`/${locale}/assistant`}
      title={t('assistant.title')}
      hint={t('assistant.hint')}
      openLabel={t('assistant.open')}
      prompts={[t('assistant.prompts.overdue'), t('assistant.prompts.collected'), t('assistant.prompts.leads')]}
    />
  ) : null;
  const checklistNode = !demo ? <GettingStartedChecklist locale={locale} /> : null;
  // Lower row without holes: one item spans the row, two sit side by side, three put due installments and the checklist in one column.
  const lowerCols: React.ReactNode[][] =
    [dueNode, assistantNode, checklistNode].filter(Boolean).length === 3
      ? [[dueNode, checklistNode], [assistantNode]]
      : [[dueNode, assistantNode, checklistNode].filter(Boolean)].flatMap((all) => (all.length === 2 ? [[all[0]], [all[1]]] : [all]));

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <header className="flex flex-col gap-0.5">
        <h1 className="text-xl font-semibold tracking-tight md:text-2xl">{t('hello', { name })}</h1>
        <p className="text-sm text-muted">{dateLabel}</p>
      </header>

      <SampleDataBanner
        demo={demo}
        demoCompanyId={shell.active.id}
        realCompany={home ? { id: home.id, name: home.name } : null}
      />

      <div className={`grid gap-3 sm:gap-4 ${gridCols}`}>{cards}</div>

      {leadsOn || creditOn ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {leadsOn ? (
            <DashPanel
              title={t('charts.leadsTitle')}
              className={creditOn ? '' : 'lg:col-span-2'}
              end={
                <ChartLegend
                  caption={t('charts.last8Weeks')}
                  items={[
                    { label: t('charts.created'), color: SERIES_COLOR.accent },
                    { label: t('charts.won'), color: SERIES_COLOR.accentSoft },
                  ]}
                />
              }
            >
              <GroupedBarChart
                title={t('charts.leadsTitle')}
                data={weeklyData}
                series={[
                  { key: 'created', name: t('charts.created'), color: SERIES_COLOR.accent },
                  { key: 'won', name: t('charts.won'), color: SERIES_COLOR.accentSoft },
                ]}
                locale={locale}
                rtl={rtl}
                emptyLabel={t('charts.noData')}
              />
            </DashPanel>
          ) : null}
          {creditOn ? (
            <DashPanel
              title={t('charts.collectedTitle')}
              className={leadsOn ? '' : 'lg:col-span-2'}
              end={<ChartLegend caption={t('charts.last6Months')} items={[]} />}
            >
              <AreaChart
                title={t('charts.collectedTitle')}
                seriesName={t('kpi.collectedThisMonth')}
                data={monthlyData}
                locale={locale}
                rtl={rtl}
                emptyLabel={t('charts.noData')}
              />
            </DashPanel>
          ) : null}
        </div>
      ) : null}

      {leadsOn ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <DashPanel title={t('sources.title')} subtitle={t('sources.subtitle')}>
            {sourceTotal === 0 ? (
              <p className="py-6 text-center text-sm text-muted">{t('sources.empty')}</p>
            ) : (
              <>
                <DonutChart
                  slices={sources.map((s, i) => ({ count: s.count, color: accentTint(i, sources.length) }))}
                  centerValue={nf.format(sourceTotal)}
                  centerLabel={t('sources.total')}
                  rtl={rtl}
                />
                <LegendRows
                  items={sources.map((s, i) => ({
                    key: s.source,
                    label: sourceLabel(s.source),
                    value: nf.format(s.count),
                    pct: pct.format(s.count / sourceTotal),
                    color: accentTint(i, sources.length),
                  }))}
                />
              </>
            )}
          </DashPanel>

          <DashPanel title={t('funnel.title')} subtitle={t('funnel.subtitle', { count: funnelTotal })}>
            {funnelTotal === 0 ? (
              <p className="py-6 text-center text-sm text-muted">{t('sources.empty')}</p>
            ) : (
              <>
                <FunnelChart counts={funnel.map((s) => s.count)} rtl={rtl} />
                <LegendRows
                  items={funnel.map((s, i) => ({
                    key: s.key,
                    label: s.label,
                    value: nf.format(s.count),
                    pct: pct.format(s.count / funnelTotal),
                    color: accentTint(i, funnel.length),
                  }))}
                />
                {funnelGrouped ? (
                  <details className="text-sm">
                    <summary className="cursor-pointer text-xs font-medium text-accent">{t('funnel.showAll')}</summary>
                    <ul className="mt-2 flex flex-col divide-y divide-separator">
                      {stageSegments.map((s) => (
                        <li key={s.key} className="flex items-center justify-between gap-3 py-1.5">
                          <span className="min-w-0 truncate">{s.label}</span>
                          <span className="font-semibold tabular-nums">{nf.format(s.count)}</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
              </>
            )}
          </DashPanel>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        {leadsOn ? (
          <DashPanel
            title={t('recent.title')}
            end={
              <Link href={`/${locale}/crm`} className="text-xs font-medium text-accent hover:underline">
                {t('viewAll')}
              </Link>
            }
          >
            {recent.length === 0 ? (
              <p className="py-2 text-sm text-muted">{t('recent.empty')}</p>
            ) : (
              <ul className="flex flex-col">
                {recent.map((l: LeadRow) => (
                  <ListRow
                    key={l.id}
                    href={`/${locale}/crm/${l.id}`}
                    avatar={<SquareAvatar text={initials(l.name)} />}
                    title={l.name}
                    subtitle={[stageLabel(l.stageName, locale), l.salespersonName].filter(Boolean).join(' · ')}
                    end={
                      <>
                        {l.expectedCents !== null && l.expectedCents > 0n ? <span className="font-semibold">{money(l.expectedCents)}</span> : null}
                        <span className="text-xs text-muted">{ageLabel(l.createdAt)}</span>
                      </>
                    }
                  />
                ))}
              </ul>
            )}
          </DashPanel>
        ) : null}
        <div className={`grid min-w-0 ${leadsOn ? '' : 'lg:col-span-2'}`}>
          <MyActivities
            rows={activities}
            limit={5}
            filter={activityFilter}
            basePath={`/${locale}/dashboard`}
            viewAll={{ href: `/${locale}/tasks`, label: t('viewAll') }}
          />
        </div>
      </div>

      {lowerCols.some((c) => c.length > 0) ? (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {lowerCols.map((col, i) => (
            <div key={i} className={`flex min-w-0 flex-col gap-4 ${lowerCols.length === 1 ? 'lg:col-span-2' : ''}`}>
              {col.map((node, j) => (
                <div key={j} className="min-w-0">
                  {node}
                </div>
              ))}
            </div>
          ))}
        </div>
      ) : null}

      <section className="flex flex-col gap-4">
        <h2 className="text-base font-semibold tracking-tight">{t('applications')}</h2>
        {shell.apps.length === 0 ? (
          <p className="text-sm text-muted">{t('applicationsEmpty')}</p>
        ) : (
          <AppTiles
            apps={shell.apps}
            pillarLabel={(p) => tPillar(p)}
            labelOf={(key) => (tAll.has(key) ? tAll(key) : key)}
          />
        )}
      </section>
    </div>
  );
}

/** The overdue-activities card stands in when neither lead nor credit cards are shown, so the grid is never empty. */
function showActivitiesCard(leadsOn: boolean, creditOn: boolean): boolean {
  return !leadsOn && !creditOn;
}

/** Names typed in capitals ("SAMIR SAADI") read as shouting in a greeting; title-case them. */
function displayName(raw: string, locale: string): string {
  if (raw !== raw.toLocaleUpperCase(locale) || raw === raw.toLocaleLowerCase(locale)) return raw;
  return raw
    .toLocaleLowerCase(locale)
    .replace(/(^|[\s'’-])(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toLocaleUpperCase(locale));
}
