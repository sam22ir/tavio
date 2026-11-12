import { getTranslations, setRequestLocale } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';
import { withPageCtx } from '@/core/actions/page-ctx';
import { routing } from '@/i18n/routing';
import { stockLevels } from '@/modules/inventory/service/stock';
import { Card } from '@/ui/primitives/card';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/ui/primitives/table';

export default async function StockPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations('inventory');
  const result = await withPageCtx((ctx) => stockLevels(ctx));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">{t('stock.title')}</h1>
        <p className="text-sm text-muted">{t('stock.help')}</p>
      </div>
      {result.ok ? (
        result.value.length === 0 ? (
          <p className="text-sm text-muted">{t('common.empty')}</p>
        ) : (
          <Card className="gap-4 p-5">
              <div className="overflow-x-auto">
                <Table aria-label={t('stock.title')}>
                  <TableHeader>
                    <TableRow>
                      <TableHead isRowHeader>{t('fields.product')}</TableHead>
                      <TableHead className="text-end">{t('fields.on_hand')}</TableHead>
                      <TableHead className="text-end">{t('fields.reserved')}</TableHead>
                      <TableHead className="text-end">{t('fields.available')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {result.value.map((row) => (
                      <TableRow key={row.productId}>
                        <TableCell className="break-words">{row.productName}</TableCell>
                        <TableCell className="text-end">{row.onHand}</TableCell>
                        <TableCell className="text-end">{row.reserved}</TableCell>
                        <TableCell className="text-end">{row.available}</TableCell>
                      </TableRow>
                    ))}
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
