import Link from 'next/link';
import { ChevronLeft, MessageCircle, Phone } from 'lucide-react';
import { stageLabel } from '@/modules/crm/stage-names';
import { getLocale, getTranslations, setRequestLocale } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';
import { routing, type Locale } from '@/i18n/routing';
import { withPageCtx } from '@/core/actions/page-ctx';
import { formatDzd } from '@/core/money';
import { Button, buttonVariants } from '@/ui/primitives/button';
import { cn } from '@/ui/lib/cn';
import { RecordForm } from '@/ui/views/record-form';
import { Chatter } from '@/modules/chatter/ui/chatter';
import * as crm from '@/modules/crm/service';
import {
  markLostAction,
  markWonAction,
  reopenLeadAction,
  logAttemptAction,
  updateLeadFormAction,
  createQuoteForm,
} from '@/modules/crm/actions';
import { leadFormEntity } from '@/modules/crm/ui/form-entity';
import { LeadStatusActions } from '@/modules/crm/ui/lead-status-actions';
import { RelatedLinks } from '@/ui/views/related-links';
import { RecordTabs } from '@/ui/views/record-tabs';
import { StatusChip } from '@/ui/blocks/tint';
import { toneForStatus } from '@/ui/blocks/status';
import { Card } from '@/ui/primitives/card';
import { Meter } from '@/ui/primitives/progress';

const SECTION_LABEL = 'text-xs font-medium tracking-wide text-muted uppercase';
const TILE = 'flex flex-col gap-0.5 rounded-xl bg-surface-secondary p-3';
const TILE_LABEL = 'text-xs text-muted';

// Digits only: 0XXXXXXXXX becomes 213XXXXXXXXX. Returns null when the number looks invalid.
function waNumber(phone: string): string | null {
  let digits = phone.replace(/[^\d+]/g, '').replace(/^\+/, '').replace(/^00/, '');
  if (digits.startsWith('0')) digits = `213${digits.slice(1)}`;
  return /^\d{8,15}$/.test(digits) ? digits : null;
}

export default async function LeadPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const t = await getTranslations('crm.ui');
  const tRel = await getTranslations('relations');
  const tCrm = await getTranslations('crm');
  const tViews = await getTranslations('views');
  const loc = (await getLocale()) as Locale;

  const data = await withPageCtx(async (ctx) => {
    const lead = await crm.getLead(ctx, id);
    if (!lead.ok) return null;
    const reasons = await crm.listLostReasons(ctx);
    const pipeline = await crm.ensureDefaultPipeline(ctx);
    const stages = pipeline.ok ? await crm.listStages(ctx, pipeline.value.id) : null;
    // listStages has no requirements column; leadsByStage carries it per stage.
    const groups = pipeline.ok ? await crm.leadsByStage(ctx, pipeline.value.id) : null;
    const requirements =
      groups?.ok ? (groups.value.find((g) => g.stage.id === lead.value.stageId)?.stage.requirements ?? null) : null;
    return {
      lead: lead.value,
      reasons: reasons.ok ? (reasons.value as { id: string; name: string }[]) : [],
      stages: stages?.ok ? stages.value.map((s) => ({ id: s.id, name: stageLabel(s.name, locale) })) : [],
      requirements,
    };
  });
  if (!data) notFound();

  const { lead, reasons, stages, requirements } = data;
  const rawStageName = stages.find((s) => s.id === lead.stageId)?.name ?? (lead.stageName as string | undefined);
  const stageName = rawStageName ? stageLabel(rawStageName, locale) : undefined;
  const cents = lead.expectedCents;
  const amount = cents === null ? '—' : formatDzd(cents, loc);
  // The edit form takes the amount as a decimal string ("1500.50").
  const expectedInput = cents === null ? '' : `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`;
  const phone = typeof lead.phone === 'string' && lead.phone ? lead.phone : null;
  const wa = phone ? waNumber(phone) : null;

  const status = String(lead.status ?? 'open');
  const statusLabel = tCrm.has(`options.status.${status}`) ? tCrm(`options.status.${status}`) : status;
  const contactName = lead.contactName || lead.partnerName;
  const hasContact = Boolean(contactName || phone || lead.email);

  return (
    <section className="flex flex-col gap-4">
      <Link href={`/${locale}/crm`} className="inline-flex items-center gap-1 self-start text-sm text-muted hover:text-foreground">
        <ChevronLeft aria-hidden="true" className="size-4 rtl:-scale-x-100" />
        {t('back')}
      </Link>

      {/* Header: who the lead is, then what you can do with it. */}
      <Card className="gap-4 p-4 md:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight break-words">{String(lead.name)}</h1>
              <StatusChip tint={toneForStatus(status)}>{statusLabel}</StatusChip>
            </div>
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
              {lead.reference ? <span className="tabular-nums">{lead.reference}</span> : null}
              {lead.reference && lead.partnerId ? <span aria-hidden="true">·</span> : null}
              {lead.partnerId ? (
                <Link href={`/${locale}/contacts/${lead.partnerId}`} className="text-accent underline-offset-4 hover:underline">
                  {lead.partnerName || tRel('lead.contact')}
                </Link>
              ) : null}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:justify-end">
            <LeadStatusActions
              id={id}
              status={status}
              reasons={reasons}
              markWon={markWonAction}
              markLost={markLostAction}
              reopen={reopenLeadAction}
              logAttempt={logAttemptAction}
            />
            <form action={createQuoteForm}>
              <input type="hidden" name="id" value={id} />
              <Button type="submit" size="sm" variant="outline">
                {t('newQuote')}
              </Button>
            </form>
            <Link
              href={`/${locale}/credit/contracts/new?lead=${encodeURIComponent(id)}`}
              className={cn(buttonVariants({ size: 'sm', variant: 'outline' }))}
            >
              {t('convert')}
            </Link>
          </div>
        </div>
        <RelatedLinks source="crm.lead" id={id} />
      </Card>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start">
        {/* Summary: first on phones, at the side on wide screens. */}
        <Card className="gap-5 p-4 md:p-5 xl:order-2">
          <section className="flex flex-col gap-2">
            <h2 className={SECTION_LABEL}>{t('pipelineFilter')}</h2>
            <dl className="grid grid-cols-2 gap-2">
              <div className={TILE}>
                <dt className={TILE_LABEL}>{t('expected')}</dt>
                <dd className="font-semibold tabular-nums">{amount}</dd>
              </div>
              <div className={TILE}>
                <dt className={TILE_LABEL}>{t('stage')}</dt>
                <dd className="font-semibold break-words">{stageName ?? '—'}</dd>
                <dd className="text-xs text-muted">{t('daysInStage', { count: lead.daysInStage })}</dd>
              </div>
              <div className={TILE}>
                <dt className={TILE_LABEL}>{tCrm('fields.probability')}</dt>
                <dd className="font-semibold tabular-nums">{lead.probability}%</dd>
                <dd className="mt-1">
                  <Meter
                    aria-label={tCrm('fields.probability')}
                    value={Math.min(100, Math.max(0, lead.probability))}
                    size="sm"
                    trackClassName="rounded-full"
                    fillClassName="rounded-full"
                  />
                </dd>
              </div>
              <div className={TILE}>
                <dt className={TILE_LABEL}>{tCrm('fields.attemptCount')}</dt>
                <dd className="font-semibold tabular-nums">{lead.attemptCount}</dd>
              </div>
            </dl>
          </section>

          {hasContact ? (
            <section className="flex flex-col gap-2">
              <h2 className={SECTION_LABEL}>{tRel('lead.contact')}</h2>
              <div className="flex flex-col gap-0.5 text-sm">
                {contactName ? <p className="font-medium break-words">{contactName}</p> : null}
                {phone ? (
                  <p dir="ltr" className="text-muted tabular-nums rtl:text-end">
                    {phone}
                  </p>
                ) : null}
                {lead.email ? (
                  <a href={`mailto:${lead.email}`} className="break-all text-muted underline-offset-4 hover:underline">
                    {lead.email}
                  </a>
                ) : null}
              </div>
              {phone ? (
                <div className="flex flex-wrap gap-2">
                  <a href={`tel:${phone}`} className={cn(buttonVariants({ size: 'sm', variant: 'outline' }), 'gap-1.5')}>
                    <Phone aria-hidden="true" className="size-4" />
                    {t('call')}
                  </a>
                  {wa ? (
                    <a
                      href={`https://wa.me/${wa}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={cn(buttonVariants({ size: 'sm', variant: 'outline' }), 'gap-1.5')}
                    >
                      <MessageCircle aria-hidden="true" className="size-4" />
                      {t('whatsapp')}
                    </a>
                  ) : null}
                </div>
              ) : null}
            </section>
          ) : null}

          {lead.salespersonName ? (
            <section className="flex flex-col gap-2">
              <h2 className={SECTION_LABEL}>{tCrm('fields.salespersonId')}</h2>
              <div className="text-sm">
                <p className="font-medium">{lead.salespersonName}</p>
                {lead.teamName ? <p className="text-muted">{lead.teamName}</p> : null}
              </div>
            </section>
          ) : null}

          {requirements ? (
            <section className="flex flex-col gap-2">
              <h2 className={SECTION_LABEL}>{t('stageRequirements')}</h2>
              <p className="text-sm whitespace-pre-line">{requirements}</p>
            </section>
          ) : null}
        </Card>

        <RecordTabs
          tabs={[
            {
              value: 'details',
              label: t('editTitle'),
              content: (
                <RecordForm
                  entity={leadFormEntity}
                  action={updateLeadFormAction}
                  values={{ ...lead, expectedRevenueCents: expectedInput }}
                  hidden={{ id }}
                  relationOptions={{
                    stageId: stages.map((s) => ({ value: s.id, label: stageLabel(s.name, locale) })),
                  }}
                />
              ),
            },
            {
              value: 'activity',
              label: tViews('activity'),
              content: (
                <Card className="max-w-3xl p-4 md:p-6 gap-0">
                  <Chatter entity="crm.lead" recordId={id} hideTitle />
                </Card>
              ),
            },
          ]}
        />
      </div>
    </section>
  );
}
