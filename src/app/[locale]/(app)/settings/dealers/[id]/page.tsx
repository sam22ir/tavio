import { getTranslations, setRequestLocale } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';
import { routing } from '@/i18n/routing';
import { withPageCtx } from '@/core/actions/page-ctx';
import { can } from '@/core/perms';
import { updateDealerFormAction } from '@/modules/platform/dealer-actions';
import { dealerEntity } from '@/modules/platform/dealer-entity';
import { DEALER_WRITE, getDealer } from '@/modules/platform/service/dealers';
import { RecordForm } from '@/ui/views/record-form';
import { DealerInviteForm } from '@/modules/platform/ui/dealer-invite-form';

export default async function EditDealerPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations('dealers');
  const dealer = await withPageCtx(async (ctx) => {
    if (!can(ctx.perms, DEALER_WRITE)) return null;
    const r = await getDealer(ctx, id);
    return r.ok ? r.value : null;
  });
  if (!dealer) notFound();

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">{t('edit')}</h1>
      <RecordForm
        entity={dealerEntity}
        action={updateDealerFormAction}
        values={{
          ...dealer,
          commissionBps: Number(dealer.commissionBps ?? 0),
          agreementRef: dealer.agreementRef ?? '',
        }}
        hidden={{ id }}
      />
      <DealerInviteForm dealerId={id} />
    </div>
  );
}
