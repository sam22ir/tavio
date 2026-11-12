import Link from 'next/link';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';
import { routing } from '@/i18n/routing';
import { withPageCtx } from '@/core/actions/page-ctx';
import { parseListQuery } from '@/core/entities/list-query';
import { buttonVariants } from '@/ui/primitives/button';
import { DataList } from '@/ui/views/data-list';
import { cn } from '@/ui/lib/cn';
import { Label } from '@/ui/primitives/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/primitives/select';
import * as crm from '@/modules/crm/service';
import { leadEntity } from '@/modules/crm/entities';

export default async function CrmListPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const sp = await searchParams;
  const query = parseListQuery(sp, leadEntity);
  const teamParam = typeof sp.teamId === 'string' ? sp.teamId : '';
  if (teamParam) query.filters = { ...query.filters, teamId: teamParam };
  const t = await getTranslations('crm.ui');
  const ioT = await getTranslations('io.import');
  const requested = typeof sp.pipeline === 'string' ? sp.pipeline : undefined;
  const data = await withPageCtx(async (ctx) => {
    const pipelines = await crm.listPipelines(ctx);
    if (!pipelines.ok) return null;
    const selected =
      pipelines.value.find((p) => p.id === requested) ??
      pipelines.value.find((p) => p.isDefault) ??
      pipelines.value[0];
    if (!selected) return null;
    const [result, teams] = await Promise.all([
      crm.listLeads(ctx, { ...query, filters: { ...query.filters, pipelineId: selected.id } }),
      crm.listTeams(ctx),
    ]);
    return { result, teams: teams.ok ? teams.value : [], pipelines: pipelines.value, pipelineId: selected.id };
  });
  if (!data) return <p role="alert" className="rounded-2xl bg-tint-danger p-4 text-sm text-tint-danger-fg">{t('loadError')}</p>;
  const result = data.result;

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{t('title')}</h1>
        <nav aria-label={t('viewToggle')} className="flex gap-1">
          <Link href={`/${locale}/crm`} className={cn(buttonVariants({ size: 'sm', variant: 'outline' }))}>
            {t('kanban')}
          </Link>
          <Link href={`/${locale}/crm/list`} aria-current="page" className={cn(buttonVariants({ size: 'sm' }))}>
            {t('list')}
          </Link>
          <Link href={`/${locale}/crm/new`} className={cn(buttonVariants({ size: 'sm' }))}>
            {t('newLead')}
          </Link>
          <Link href={`/${locale}/crm/teams`} className={cn(buttonVariants({ size: 'sm', variant: 'outline' }))}>
            {t('teams')}
          </Link>
        </nav>
      </div>

      <form method="get" className="flex flex-wrap items-center gap-2 text-sm">
        <Label id="pipeline-filter-label">{t('pipelineFilter')}</Label>
        <div className="w-52">
          <Select name="pipeline" aria-labelledby="pipeline-filter-label" defaultValue={data.pipelineId}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {data.pipelines.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Label id="team-filter-label">{t('teamFilter')}</Label>
        <div className="w-52">
          <Select name="teamId" aria-labelledby="team-filter-label" placeholder={t('allTeams')} defaultValue={teamParam}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="">{t('allTeams')}</SelectItem>
              {data.teams.map((team) => (
                <SelectItem key={team.id} value={team.id}>
                  {team.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <button type="submit" className={cn(buttonVariants({ size: 'sm', variant: 'outline' }))}>
          {t('applyFilter')}
        </button>
      </form>

      {result.ok ? (
        <DataList
          label={t('title')}
          entity={leadEntity}
          result={result.value}
          query={query}
          basePath={`/${locale}/crm/list`}
          rowHref={(r) => `/${locale}/crm/${r.id}`}
          actions={
            <Link href={`/${locale}/import/crm.lead`} className={cn(buttonVariants({ size: 'sm', variant: 'outline' }))}>
              {ioT('button')}
            </Link>
          }
        />
      ) : (
        <p role="alert" className="rounded-2xl bg-tint-danger p-4 text-sm text-tint-danger-fg">
          {t('loadError')}
        </p>
      )}
    </section>
  );
}
