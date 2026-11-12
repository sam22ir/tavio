import { getTranslations, setRequestLocale } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';
import { withPageCtx } from '@/core/actions/page-ctx';
import { routing } from '@/i18n/routing';
import { stockValuation } from '@/modules/inventory/service/valuation-report';
import { listWarehouses } from '@/modules/inventory/service/warehouses';
import { formatDzd } from '@/core/money';
import { Card } from '@/ui/primitives/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/primitives/select';
import { PlainTable, PlainTableHeader, PlainTableBody, PlainTableRow, PlainTableHead, PlainTableCell } from '@/ui/primitives/plain-table';

export default async function ValuationPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ warehouse?: string }>;
}) {
  const { locale: rawLocale } = await params;
  if (!hasLocale(routing.locales, rawLocale)) notFound();
  const locale = rawLocale === 'ar' || rawLocale === 'en' ? rawLocale : 'fr';
  setRequestLocale(rawLocale);
  const t = await getTranslations('inventory');
  const { warehouse } = await searchParams;
  const warehouseId = warehouse && /^[0-9a-f-]{36}$/i.test(warehouse) ? warehouse : undefined;
  const [report, warehouses] = await Promise.all([
    withPageCtx((ctx) => stockValuation(ctx, { warehouseId })),
    withPageCtx((ctx) => listWarehouses(ctx)),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">{t('valuation.title')}</h1>
        <p className="text-sm text-muted">{t('valuation.help')}</p>
      </div>
      <form method="get" className="flex flex-wrap items-end gap-3">
        <div className="w-60">
          <Select name="warehouse" label={t('fields.warehouse')} placeholder={t('valuation.all_warehouses')} defaultValue={warehouseId ?? ''}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="">{t('valuation.all_warehouses')}</SelectItem>
              {warehouses.ok &&
                warehouses.value.map((w) => (
                  <SelectItem key={w.id} value={w.id}>
                    {w.name}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        </div>
        <button type="submit" className="min-h-11 rounded-2xl border border-separator px-4 text-sm">
          {t('valuation.filter')}
        </button>
      </form>
      {report.ok ? (
        report.value.rows.length === 0 ? (
          <p className="text-sm text-muted">{t('common.empty')}</p>
        ) : (
          <Card className="gap-4 p-5">
              <div className="overflow-x-auto">
                <PlainTable aria-label={t('valuation.title')}>
                  <PlainTableHeader>
                    <PlainTableRow>
                      <PlainTableHead>{t('fields.product')}</PlainTableHead>
                      <PlainTableHead className="text-end">{t('fields.on_hand')}</PlainTableHead>
                      <PlainTableHead className="text-end">{t('valuation.avg_cost')}</PlainTableHead>
                      <PlainTableHead className="text-end">{t('valuation.value')}</PlainTableHead>
                    </PlainTableRow>
                  </PlainTableHeader>
                  <PlainTableBody>
                    {report.value.rows.map((row) => (
                      <PlainTableRow key={row.productId}>
                        <PlainTableCell className="break-words">{row.productName}</PlainTableCell>
                        <PlainTableCell className="text-end">{row.onHand}</PlainTableCell>
                        <PlainTableCell className="text-end">{formatDzd(BigInt(row.avgCostCents), locale)}</PlainTableCell>
                        <PlainTableCell className="text-end">{formatDzd(BigInt(row.valueCents), locale)}</PlainTableCell>
                      </PlainTableRow>
                    ))}
                    <PlainTableRow className="font-semibold">
                      <PlainTableCell colSpan={3}>{t('valuation.total')}</PlainTableCell>
                      <PlainTableCell className="text-end">{formatDzd(BigInt(report.value.totalCents), locale)}</PlainTableCell>
                    </PlainTableRow>
                  </PlainTableBody>
                </PlainTable>
              </div>
          </Card>
        )
      ) : (
        <p role="alert" className="text-sm text-danger">{t('common.error')}</p>
      )}
    </div>
  );
}
