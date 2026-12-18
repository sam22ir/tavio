import Link from 'next/link';
import { stageLabel } from '@/modules/crm/stage-names';
import { getLocale, getTranslations, setRequestLocale } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';
import { routing, type Locale } from '@/i18n/routing';
import { withPageCtx } from '@/core/actions/page-ctx';
import { can } from '@/core/perms';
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
  addLeadItemAction,
  applyAssignAction,
  updateLeadItemAction,
  removeLeadItemAction,
} from '@/modules/crm/actions';
import { leadFormEntity } from '@/modules/crm/ui/form-entity';
import { AssignBar } from '@/modules/crm/ui/assign-bar';
import { LeadItems } from '@/modules/crm/ui/lead-items';
import { LeadStatusActions } from '@/modules/crm/ui/lead-status-actions';
import { RelatedLinks } from '@/ui/views/related-links';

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
  const tf = await getTranslations('crm.fields');
  const loc = (await getLocale()) as Locale;

  const data = await withPageCtx(async (ctx) => {
    const lead = await crm.getLead(ctx, id);
    if (!lead.ok) return null;
    const items = await crm.listLeadItems(ctx, id);
    const targets = await crm.listAssignTargets(ctx);
    const reasons = await crm.listLostReasons(ctx);
    // The stages of the lead's own pipeline, which may not be the company default.
    const pipelineId = lead.value.pipelineId;
    const stages = await crm.listStages(ctx, pipelineId);
    // listStages has no requirements column; leadsByStage carries it per stage.
    const groups = await crm.leadsByStage(ctx, pipelineId);
    const requirements =
      groups?.ok ? (groups.value.find((g) => g.stage.id === lead.value.stageId)?.stage.requirements ?? null) : null;
    return {
      lead: lead.value,
      items: items.ok ? items.value : [],
      targets: targets.ok && can(ctx.perms, crm.ASSIGN_PERM) ? targets.value : null,
      can: {
        write: can(ctx.perms, 'crm.lead.write'),
        quote: can(ctx.perms, 'sales.order.write'),
        contract: can(ctx.perms, 'credit_sales.contract.write'),
      },
      reasons: reasons.ok ? (reasons.value as { id: string; name: string }[]) : [],
      stages: stages.ok ? stages.value.map((s) => ({ id: s.id, name: stageLabel(s.name, locale) })) : [],
      wonStageName: stages.ok ? stages.value.find((s) => s.isWon)?.name : undefined,
      requirements,
    };
  });
  if (!data) notFound();

  const { lead, items, targets, reasons, stages, wonStageName, requirements, can: allowed } = data;
  const rawStageName = stages.find((s) => s.id === lead.stageId)?.name ?? (lead.stageName as string | undefined);
  const stageName = rawStageName ? stageLabel(rawStageName, locale) : undefined;
  const cents = lead.expectedCents;
  const amount = cents === null ? '—' : formatDzd(cents, loc);
  // The edit form takes the amount as a decimal string ("1500.50").
  const expectedInput = cents === null ? '' : `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`;
  const contactName = typeof lead.contactName === 'string' ? lead.contactName.trim() : '';
  const phone = typeof lead.phone === 'string' && lead.phone ? lead.phone : null;
  const wa = phone ? waNumber(phone) : null;

  const assignedTo =
    [lead.salespersonName, lead.teamName].filter((v): v is string => typeof v === 'string' && v !== '').join(' · ') || null;
  const summary: { label: string; value: React.ReactNode }[] = [
    { label: t('stage'), value: stageName ?? '—' },
    { label: t('status'), value: String(lead.status ?? '—') },
    { label: t('expected'), value: <span className="tabular-nums">{amount}</span> },
    { label: tf('salespersonName'), value: assignedTo ?? '—' },
    ...(phone
      ? [
          {
            label: tf('phone'),
            value: (
              <a href={`tel:${phone}`} dir="ltr" className="underline-offset-4 hover:underline">
                {phone}
              </a>
            ),
          },
        ]
      : []),
  ];

  return (
    <section className="flex flex-col gap-6">
      {/* 1. Who and where the deal stands */}
      <header className="flex flex-col gap-4">
        <Link href={`/${locale}/crm`} className="text-sm text-muted hover:underline">
          {t('back')}
        </Link>
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight break-words">{contactName || String(lead.name)}</h1>
          {contactName ? <p className="text-sm text-muted break-words">{String(lead.name)}</p> : null}
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-2xl border border-separator bg-surface p-4 text-sm sm:grid-cols-4">
          {summary.map((item) => (
            <div key={item.label} className="flex min-w-0 flex-col gap-0.5">
              <dt className="text-muted">{item.label}</dt>
              <dd className="font-medium break-words">{item.value}</dd>
            </div>
          ))}
        </dl>
        {requirements ? (
          <div className="rounded-2xl border border-separator bg-default/40 p-3 text-sm">
            <p className="font-medium">{t('stageRequirements')}</p>
            <p className="whitespace-pre-line text-muted">{requirements}</p>
          </div>
        ) : null}
      </header>

      {/* 2. What to do next: move the deal, reach the customer, sell */}
      <div className="flex flex-col gap-3">
        <LeadStatusActions
          id={id}
          status={String(lead.status ?? 'open')}
          reasons={reasons}
          wonStageName={wonStageName ? stageLabel(wonStageName, locale) : undefined}
          markWon={markWonAction}
          markLost={markLostAction}
          reopen={reopenLeadAction}
          logAttempt={logAttemptAction}
        />
        <div className="flex flex-wrap items-center gap-2">
          {phone ? (
            <a href={`tel:${phone}`} className={cn(buttonVariants({ size: 'sm', variant: 'outline' }))}>
              {t('call')}
            </a>
          ) : null}
          {wa ? (
            <a
              href={`https://wa.me/${wa}`}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(buttonVariants({ size: 'sm', variant: 'outline' }))}
            >
              {t('whatsapp')}
            </a>
          ) : null}
          {allowed.quote && allowed.write ? (
            <form action={createQuoteForm}>
              <input type="hidden" name="id" value={id} />
              <Button type="submit" size="sm" className="min-h-11">
                {t('newQuote')}
              </Button>
            </form>
          ) : null}
          {allowed.contract && allowed.write ? (
            <Link
              href={`/${locale}/credit/contracts/new?lead=${encodeURIComponent(id)}`}
              className={cn(buttonVariants({ size: 'sm', variant: 'outline' }))}
            >
              {t('convert')}
            </Link>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <RelatedLinks source="crm.lead" id={id} />
          {lead.partnerId ? (
            <Link href={`/${locale}/contacts/${lead.partnerId}`} className="text-sm text-primary underline-offset-4 hover:underline">
              {tRel('lead.contact')}
            </Link>
          ) : null}
        </div>
      </div>

      {targets ? (
        <AssignBar
          leadId={id}
          members={targets.members}
          teams={targets.teams}
          apply={applyAssignAction}
          current={assignedTo}
        />
      ) : null}

      {/* 3. What they want to buy */}
      <LeadItems
        leadId={id}
        canEdit={allowed.write}
        items={items.map((i) => ({
          id: i.id,
          name: i.name,
          quantity: i.quantity,
          unitPriceCents: i.unitPriceCents.toString(),
          priceInput: `${i.unitPriceCents / 100n}.${String(i.unitPriceCents % 100n).padStart(2, '0')}`,
        }))}
        add={addLeadItemAction}
        update={updateLeadItemAction}
        remove={removeLeadItemAction}
      />

      {/* 4. The record: financing note and activity beside the editable details */}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <Chatter entity="crm.lead" recordId={id} />
        <details open className="rounded-2xl border border-separator bg-surface p-4">
          <summary className="cursor-pointer text-base font-medium">{t('editTitle')}</summary>
          <div className="mt-3">
            <RecordForm
              entity={leadFormEntity}
              action={updateLeadFormAction}
              values={{ ...lead, expectedRevenueCents: expectedInput }}
              hidden={{ id }}
              relationOptions={{
                stageId: stages.map((s) => ({ value: s.id, label: stageLabel(s.name, locale) })),
              }}
            />
          </div>
        </details>
      </div>
    </section>
  );
}
