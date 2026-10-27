import { getTranslations, setRequestLocale } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';
import { routing } from '@/i18n/routing';
import { withPageCtx } from '@/core/actions/page-ctx';
import { can } from '@/core/perms';
import { createDealerFormAction } from '@/modules/platform/dealer-actions';
import { dealerEntity } from '@/modules/platform/dealer-entity';
import { DEALER_WRITE } from '@/modules/platform/service/dealers';
import { RecordForm } from '@/ui/views/record-form';

export default async function NewDealerPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations('dealers');
  const allowed = await withPageCtx(async (ctx) => can(ctx.perms, DEALER_WRITE));
  if (!allowed) notFound();

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">{t('new')}</h1>
      <RecordForm
        entity={dealerEntity}
        action={createDealerFormAction}
        values={{ commissionBps: 0, missedPaymentRule: 'paid_from_collected', payoutSchedule: 'manual', faciliteAllowed: true, active: true }}
      />
    </div>
  );
}
