import Link from 'next/link';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';
import { withPageCtx } from '@/core/actions/page-ctx';
import { routing } from '@/i18n/routing';
import { cancelDeliveryForm, validateDeliveryForm } from '@/modules/inventory/actions';
import { listDeliveries, partnerDisplayNames, SIGNED_BY_REQUIRED } from '@/modules/inventory/service/deliveries';
import { ErrorToast } from '@/ui/feedback/error-toast';
import { Button } from '@/ui/primitives/button';
import { Card } from '@/ui/primitives/card';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/ui/primitives/table';

export default async function DeliveriesPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ error?: string; f_sourceId?: string; f_partnerId?: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations('inventory');
  const tViews = await getTranslations('views');
  const { error: failure, f_sourceId, f_partnerId } = await searchParams;
  const result = await withPageCtx((ctx) => listDeliveries(ctx, { sourceId: f_sourceId, partnerId: f_partnerId }));
  const names = result.ok
    ? await withPageCtx((ctx) => partnerDisplayNames(ctx, result.value.map((row) => row.partnerId)))
    : null;
  const partnerNames = names?.ok ? names.value : new Map<string, string>();

  const failureMessage =
    failure === SIGNED_BY_REQUIRED ? t(`errors.${SIGNED_BY_REQUIRED}`) : failure ? tViews('error') : null;

  return (
    <div className="flex flex-col gap-6">
      {failureMessage ? <ErrorToast message={failureMessage} /> : null}
      <h1 className="text-2xl font-semibold tracking-tight">{t('deliveries.title')}</h1>
      {result.ok ? (
        result.value.length === 0 ? (
          <p className="text-sm text-muted">{t('common.empty')}</p>
        ) : (
          <Card className="gap-4 p-5">
              <div className="overflow-x-auto">
                <Table aria-label={t('deliveries.title')}>
                  <TableHeader>
                    <TableRow>
                      <TableHead isRowHeader>{t('fields.number')}</TableHead>
                      <TableHead>{t('fields.partner')}</TableHead>
                      <TableHead className="text-end">{t('fields.lines')}</TableHead>
                      <TableHead>{t('fields.scheduled_date')}</TableHead>
                      <TableHead>{t('fields.delivered_at')}</TableHead>
                      <TableHead>{t('fields.state')}</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {result.value.map((row) => {
                      const open = row.state === 'draft' || row.state === 'ready';
                      return (
                        <TableRow key={row.id}>
                          <TableCell><Link href={`/${locale}/inventory/deliveries/${row.id}`} className="underline">{row.number}</Link></TableCell>
                          <TableCell className="break-words">{partnerNames.get(row.partnerId) ?? '–'}</TableCell>
                          <TableCell className="text-end">{row.lineCount}</TableCell>
                          <TableCell>{row.scheduledDate ?? '–'}</TableCell>
                          <TableCell>{row.deliveredAt ? row.deliveredAt.slice(0, 10) : '–'}</TableCell>
                          <TableCell>{t(`options.delivery_state.${row.state}`)}</TableCell>
                          <TableCell>
                            {open ? (
                              <div className="flex flex-wrap gap-2">
                                <Link href={`/${locale}/inventory/deliveries/${row.id}`} className="inline-flex h-8 items-center px-3 text-sm underline">
                                  {t('deliveries.open')}
                                </Link>
                                <form action={validateDeliveryForm}>
                                  <input type="hidden" name="id" value={row.id} />
                                  <Button type="submit" variant="outline" size="sm">
                                    {t('deliveries.validate')}
                                  </Button>
                                </form>
                                <form action={cancelDeliveryForm}>
                                  <input type="hidden" name="id" value={row.id} />
                                  <Button type="submit" variant="ghost" size="sm">
                                    {t('deliveries.cancel')}
                                  </Button>
                                </form>
                              </div>
                            ) : null}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
          </Card>
        )
      ) : (
        <p role="alert" className="text-sm text-danger">
          {t('common.error')}
        </p>
      )}
    </div>
  );
}
