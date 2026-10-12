import Link from 'next/link';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';
import { routing } from '@/i18n/routing';
import { withPageCtx } from '@/core/actions/page-ctx';
import { Button } from '@/ui/primitives/button';
import { buttonVariants } from '@/ui/primitives/button';
import { cn } from '@/ui/lib/cn';
import * as crm from '@/modules/crm/service';
import * as admin from '@/modules/crm/service/pipeline-admin';
import {
  archivePipelineForm,
  archiveStageForm,
  createPipelineForm,
  deleteTagForm,
  renamePipelineForm,
  reorderStageForm,
  saveStageForm,
  saveTagForm,
} from '@/modules/crm/pipeline-actions';

const input = 'min-h-11 rounded-md border px-3 text-sm';

export default async function PipelinesPage({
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
  const t = await getTranslations('crm.pipelines');
  const requested = typeof sp.p === 'string' ? sp.p : undefined;
  const err = typeof sp.err === 'string' ? sp.err : undefined;

  const data = await withPageCtx(async (ctx) => {
    const pipelines = await crm.listPipelines(ctx);
    if (!pipelines.ok) return null;
    const selected = pipelines.value.find((p) => p.id === requested) ?? pipelines.value.find((p) => p.isDefault) ?? pipelines.value[0];
    const stages = selected ? await admin.listAdminStages(ctx, selected.id) : null;
    const tags = await admin.listAdminTags(ctx);
    return {
      pipelines: pipelines.value,
      selected,
      stages: stages?.ok ? stages.value : [],
      tags: tags.ok ? tags.value : [],
    };
  });
  if (!data) notFound();
  const { selected, stages } = data;
  const wonCount = stages.filter((s) => s.isWon).length;

  return (
    <main className="flex flex-col gap-6 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">{t('title')}</h1>
        <Link href={`/${locale}/crm`} className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11')}>
          {t('back')}
        </Link>
      </div>

      {err ? <p role="alert" className="text-sm text-red-600">{t.has(`errors.${err}`) ? t(`errors.${err}`) : t('errors.generic')}</p> : null}
      {sp.saved ? <p role="status" className="text-sm text-green-700">{t('saved')}</p> : null}

      <section className="flex flex-col gap-3">
        <h2 className="font-medium">{t('pipelinesTitle')}</h2>
        <ul className="flex flex-col gap-2">
          {data.pipelines.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2">
              <Link href={`/${locale}/crm/pipelines?p=${p.id}`} className={cn('min-h-11 underline', p.id === selected?.id && 'font-semibold')}>
                {p.name}
                {p.isDefault ? ` (${t('default')})` : ''}
              </Link>
              <form action={renamePipelineForm} className="flex gap-2">
                <input type="hidden" name="pipelineId" value={p.id} />
                <input name="name" defaultValue={p.name} required maxLength={120} className={input} aria-label={t('rename')} />
                <Button type="submit" variant="outline" className="min-h-11">{t('rename')}</Button>
              </form>
              {!p.isDefault ? (
                <form action={archivePipelineForm}>
                  <input type="hidden" name="pipelineId" value={p.id} />
                  <Button type="submit" variant="outline" className="min-h-11">{t('archive')}</Button>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
        <form action={createPipelineForm} className="flex flex-wrap gap-2">
          <input name="name" required maxLength={120} placeholder={t('newPipeline')} className={input} aria-label={t('newPipeline')} />
          <Button type="submit" className="min-h-11">{t('create')}</Button>
        </form>
      </section>

      {selected ? (
        <section className="flex flex-col gap-3">
          <h2 className="font-medium">{t('stagesTitle', { name: selected.name })}</h2>
          {wonCount !== 1 ? <p className="text-sm text-amber-700">{t('errors.single_won')}</p> : null}
          <ol className="flex flex-col gap-3">
            {stages.map((s, idx) => (
              <li key={s.id} className="flex flex-col gap-2 rounded-md border p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm text-muted-foreground">{s.position + 1}.</span>
                  <form action={reorderStageForm}>
                    <input type="hidden" name="pipelineId" value={selected.id} />
                    <input type="hidden" name="stageId" value={s.id} />
                    <input type="hidden" name="direction" value="up" />
                    <Button type="submit" variant="outline" className="min-h-11 min-w-11" disabled={idx === 0} aria-label={t('moveUp')}>↑</Button>
                  </form>
                  <form action={reorderStageForm}>
                    <input type="hidden" name="pipelineId" value={selected.id} />
                    <input type="hidden" name="stageId" value={s.id} />
                    <input type="hidden" name="direction" value="down" />
                    <Button type="submit" variant="outline" className="min-h-11 min-w-11" disabled={idx === stages.length - 1} aria-label={t('moveDown')}>↓</Button>
                  </form>
                  <span className="text-sm">{s.leadCount} {t('leads')}</span>
                </div>
                <form action={saveStageForm} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input type="hidden" name="pipelineId" value={selected.id} />
                  <input type="hidden" name="stageId" value={s.id} />
                  <input name="name" defaultValue={s.name} required maxLength={120} className={input} aria-label={t('stageName')} />
                  <input name="probability" type="number" min={0} max={100} defaultValue={s.probability} required className={input} aria-label={t('probability')} />
                  <input name="requirements" defaultValue={s.requirements ?? ''} maxLength={1000} placeholder={t('requirements')} className={input} aria-label={t('requirements')} />
                  <div className="flex flex-wrap items-center gap-4 text-sm">
                    <label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="isWon" defaultChecked={s.isWon} />{t('won')}</label>
                    <label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="fold" defaultChecked={s.fold} />{t('fold')}</label>
                  </div>
                  <Button type="submit" variant="outline" className="min-h-11 sm:col-span-2">{t('saveStage')}</Button>
                </form>
                <form action={archiveStageForm} className="flex flex-wrap items-end gap-2">
                  <input type="hidden" name="pipelineId" value={selected.id} />
                  <input type="hidden" name="stageId" value={s.id} />
                  <label className="flex flex-col gap-1 text-sm">
                    {t('moveLeadsTo')}
                    <select name="moveLeadsTo" className={input} defaultValue="">
                      <option value="">{t('noMove')}</option>
                      {stages.filter((o) => o.id !== s.id).map((o) => (
                        <option key={o.id} value={o.id}>{o.name}</option>
                      ))}
                    </select>
                  </label>
                  <Button type="submit" variant="outline" className="min-h-11">{t('archiveStage')}</Button>
                </form>
              </li>
            ))}
          </ol>
          <form action={saveStageForm} className="grid grid-cols-1 gap-2 rounded-md border p-3 sm:grid-cols-2">
            <input type="hidden" name="pipelineId" value={selected.id} />
            <input name="name" required maxLength={120} placeholder={t('stageName')} className={input} aria-label={t('stageName')} />
            <input name="probability" type="number" min={0} max={100} defaultValue={10} required className={input} aria-label={t('probability')} />
            <input name="requirements" maxLength={1000} placeholder={t('requirements')} className={input} aria-label={t('requirements')} />
            <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="isWon" />{t('won')}</label>
            <Button type="submit" className="min-h-11 sm:col-span-2">{t('addStage')}</Button>
          </form>
        </section>
      ) : null}

      <section className="flex flex-col gap-3">
        <h2 className="font-medium">{t('tagsTitle')}</h2>
        <ul className="flex flex-col gap-2">
          {data.tags.map((tg) => (
            <li key={tg.id} className="flex flex-wrap items-center gap-2">
              <form action={saveTagForm} className="flex flex-wrap gap-2">
                <input type="hidden" name="tagId" value={tg.id} />
                <input name="name" defaultValue={tg.name} required maxLength={60} className={input} aria-label={t('tagName')} />
                <input name="color" defaultValue={tg.color ?? ''} placeholder="#RRGGBB" pattern="#[0-9A-Fa-f]{6}" className={input} aria-label={t('tagColor')} />
                <Button type="submit" variant="outline" className="min-h-11">{t('saveTag')}</Button>
              </form>
              <form action={deleteTagForm}>
                <input type="hidden" name="tagId" value={tg.id} />
                <Button type="submit" variant="outline" className="min-h-11">{t('deleteTag')}</Button>
              </form>
            </li>
          ))}
        </ul>
        <form action={saveTagForm} className="flex flex-wrap gap-2">
          <input name="name" required maxLength={60} placeholder={t('tagName')} className={input} aria-label={t('tagName')} />
          <input name="color" placeholder="#RRGGBB" pattern="#[0-9A-Fa-f]{6}" className={input} aria-label={t('tagColor')} />
          <Button type="submit" className="min-h-11">{t('addTag')}</Button>
        </form>
      </section>
    </main>
  );
}
