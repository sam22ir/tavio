import { getTranslations, setRequestLocale } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';
import { withPageCtx } from '@/core/actions/page-ctx';
import { routing } from '@/i18n/routing';
import { createReorderRuleForm } from '@/modules/inventory/actions';
import { goodsOptions } from '@/modules/inventory/service/options';
import { lowStock } from '@/modules/inventory/service/stock';
import { listWarehouses } from '@/modules/inventory/service/warehouses';
import { ActionForm } from '@/modules/inventory/ui/action-form';
import { Card } from '@/ui/primitives/card';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/ui/primitives/table';

export default async function LowStockPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations('inventory');
  const low = await withPageCtx((ctx) => lowStock(ctx));
  const products = await withPageCtx((ctx) => goodsOptions(ctx));
  const warehouses = await withPageCtx((ctx) => listWarehouses(ctx));

  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-2xl font-semibold tracking-tight">{t('low_stock.title')}</h1>
      {low.ok ? (
        low.value.length === 0 ? (
          <p className="text-sm text-muted">{t('low_stock.empty')}</p>
        ) : (
          <Card className="gap-4 p-5">
              <div className="overflow-x-auto">
                <Table aria-label={t('low_stock.title')}>
                  <TableHeader>
                    <TableRow>
                      <TableHead isRowHeader>{t('fields.product')}</TableHead>
                      <TableHead>{t('fields.warehouse')}</TableHead>
                      <TableHead className="text-end">{t('fields.on_hand')}</TableHead>
                      <TableHead className="text-end">{t('fields.min_qty')}</TableHead>
                      <TableHead className="text-end">{t('fields.to_order')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {low.value.map((row) => (
                      <TableRow key={row.reorderRuleId}>
                        <TableCell className="break-words">{row.productName}</TableCell>
                        <TableCell className="break-words">{row.warehouseName}</TableCell>
                        <TableCell className="text-end">{row.onHand}</TableCell>
                        <TableCell className="text-end">{row.minQty}</TableCell>
                        <TableCell className="text-end">{row.toOrder}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
          </Card>
        )
      ) : (
        <p role="alert" className="text-sm text-danger">{t('common.error')}</p>
      )}
      <section className="flex flex-col gap-4">
        <h2 className="text-base font-semibold">{t('low_stock.new_rule')}</h2>
        {products.ok && warehouses.ok ? (
          <ActionForm
            action={createReorderRuleForm}
            submitLabel={t('common.submit')}
            fields={[
              { name: 'productId', label: t('fields.product'), type: 'select', required: true, options: products.value },
              {
                name: 'warehouseId',
                label: t('fields.warehouse'),
                type: 'select',
                required: true,
                options: warehouses.value.map((w) => ({ value: w.id, label: w.name })),
              },
              { name: 'minQty', label: t('fields.min_qty'), required: true },
              { name: 'maxQty', label: t('fields.max_qty') },
            ]}
          />
        ) : (
          <p role="alert" className="text-sm text-danger">{t('common.error')}</p>
        )}
      </section>
    </div>
  );
}
