import Link from 'next/link';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';
import { routing } from '@/i18n/routing';
import { withPageCtx } from '@/core/actions/page-ctx';
import { can } from '@/core/perms';
import { parseListQuery } from '@/core/entities/list-query';
import { buttonVariants } from '@/ui/primitives/button';
import { DataList } from '@/ui/views/data-list';
import { cn } from '@/ui/lib/cn';
import * as crm from '@/modules/crm/service';
import { applyAssignAction, previewAssignAction } from '@/modules/crm/actions';
import { AssignBar } from '@/modules/crm/ui/assign-bar';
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
    const [result, teams, targets] = await Promise.all([
      crm.listLeads(ctx, { ...query, filters: { ...query.filters, pipelineId: selected.id } }),
      crm.listTeams(ctx),
      crm.listAssignTargets(ctx),
    ]);
    return {
      result,
      teams: teams.ok ? teams.value : [],
      targets: targets.ok ? targets.value : null,
      canAssign: can(ctx.perms, crm.ASSIGN_PERM),
      pipelines: pipelines.value,
      pipelineId: selected.id,
    };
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
        <label htmlFor="pipeline-filter">{t('pipelineFilter')}</label>
        <select id="pipeline-filter" name="pipeline" defaultValue={data.pipelineId}>
          {data.pipelines.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <label htmlFor="team-filter">{t('teamFilter')}</label>
        <select id="team-filter" name="teamId" defaultValue={teamParam}>
          <option value="">{t('allTeams')}</option>
          {data.teams.map((team) => (
            <option key={team.id} value={team.id}>
              {team.name}
            </option>
          ))}
        </select>
        <button type="submit" className={cn(buttonVariants({ size: 'sm', variant: 'outline' }))}>
          {t('applyFilter')}
        </button>
      </form>

      {result.ok && data.canAssign && data.targets ? (
        <AssignBar
          members={data.targets.members}
          teams={data.targets.teams}
          preview={previewAssignAction}
          apply={applyAssignAction}
          query={{ q: query.q, filters: { ...query.filters, pipelineId: data.pipelineId } }}
          total={result.value.total}
          defaultOpen={typeof sp.assign === 'string'}
        />
      ) : null}

      {result.ok ? (
        <DataList
          entity={leadEntity}
          result={result.value}
          query={query}
          basePath={`/${locale}/crm/list`}
          rowHref={(r) => `/${locale}/crm/${r.id}`}
          select={data.canAssign && data.targets ? { name: 'ids', form: 'assign-form', label: t('assign.selectRow') } : undefined}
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
