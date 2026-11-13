import { Suspense } from 'react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';
import { routing, type Locale } from '@/i18n/routing';
import { loadShell } from '@/ui/shell/load-shell';
import { AppTiles } from '@/ui/shell/app-tiles';
import { AssistantPanel } from '@/ui/blocks/assistant-panel';
import { Panel } from '@/ui/blocks/feed';
import { Skeleton } from '@/ui/primitives/skeleton';
import { parseActivityFilter } from '@/modules/chatter/ui/activity-filter';
import { SampleDataBanner } from '@/core/demo/sample-data-banner';
import { GettingStartedChecklist } from '@/core/demo/getting-started-checklist';
import {
  Greeting,
  GreetingSkeleton,
  KpiTiles,
  KpiTilesSkeleton,
  NeedsYouBody,
  PanelBodySkeleton,
  PipelinePanel,
} from './_blocks';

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

  // Memoised per request: the layout already resolved this, so the page adds no database work of its own.
  const shell = await loadShell(locale);
  const t = await getTranslations('shell.dashboard');
  const tPillar = await getTranslations('shell.pillars');
  const tAll = await getTranslations();
  const creditOn = shell.enabledModules.has('credit_sales');
  const crmOn = shell.enabledModules.has('crm');
  // The membership list already says which companies are demo, so no extra lookups.
  const demo = shell.active.isDemo;
  const home = demo ? (shell.companies.find((c) => !c.isDemo) ?? null) : null;

  const dateLabel = new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());
  const activityFilter = parseActivityFilter(typeof rawFilter === 'string' ? rawFilter : undefined);

  const hasAssistant = shell.apps.some((a) => a.id === 'ai_features');

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <Suspense fallback={<GreetingSkeleton />}>
          <Greeting locale={locale} />
        </Suspense>
        <p className="text-sm text-muted">{dateLabel}</p>
      </header>

      <SampleDataBanner
        demo={demo}
        demoCompanyId={shell.active.id}
        realCompany={home ? { id: home.id, name: home.name } : null}
      />

      <Suspense fallback={<KpiTilesSkeleton />}>
        <KpiTiles locale={locale} />
      </Suspense>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title={t('needsYou')} className="lg:col-span-2">
          <Suspense fallback={<PanelBodySkeleton />}>
            <NeedsYouBody locale={locale} filter={activityFilter} />
          </Suspense>
        </Panel>

        <div className="flex min-w-0 flex-col gap-4">
          {hasAssistant ? (
            <AssistantPanel
              href={`/${locale}/assistant`}
              title={t('assistant.title')}
              hint={t('assistant.hint')}
              openLabel={t('assistant.open')}
              prompts={[t('assistant.prompts.overdue'), t('assistant.prompts.collected'), t('assistant.prompts.leads')]}
            />
          ) : null}
          {!demo && (
            <Suspense fallback={<PanelBodySkeleton rows={3} />}>
              <GettingStartedChecklist locale={locale} />
            </Suspense>
          )}
        </div>
      </div>

      {crmOn ? (
        <Suspense fallback={<Skeleton className="h-64 rounded-3xl" />}>
          <PipelinePanel locale={locale} />
        </Suspense>
      ) : null}

      <section className="flex flex-col gap-4">
        <h2 className="text-lg font-semibold tracking-tight">{t('applications')}</h2>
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
