import { setRequestLocale } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';
import { routing, type Locale } from '@/i18n/routing';
import { withPageCtx } from '@/core/actions/page-ctx';
import { loadAmendmentPrint } from '@/modules/credit_sales/print/queries';
import { labels } from '@/modules/credit_sales/print/shared';
import { PrintButton } from '@/modules/credit_sales/print/print-button';
import { AmendmentView } from '@/modules/credit_sales/print/amendment-views';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Quittance de solde for a payoff, avenant for a reschedule or correction.
export default async function AmendmentPrintPage({
  params,
}: {
  params: Promise<{ locale: string; id: string; amendmentId: string }>;
}) {
  const { locale, id, amendmentId } = await params;
  if (!hasLocale(routing.locales, locale) || !UUID_RE.test(id) || !UUID_RE.test(amendmentId)) notFound();
  setRequestLocale(locale);

  const input = await withPageCtx((ctx) => loadAmendmentPrint(ctx, id, amendmentId));
  if (!input) notFound();

  const t = labels(locale as Locale);
  return (
    <div className="flex flex-col gap-4">
      <PrintButton label={t.printButton} />
      <AmendmentView input={input} />
    </div>
  );
}
