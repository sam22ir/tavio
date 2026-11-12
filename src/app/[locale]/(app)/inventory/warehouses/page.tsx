import { getTranslations, setRequestLocale } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';
import { withPageCtx } from '@/core/actions/page-ctx';
import { routing } from '@/i18n/routing';
import { createWarehouseForm } from '@/modules/inventory/actions';
import { listWarehouses } from '@/modules/inventory/service/warehouses';
import { ActionForm } from '@/modules/inventory/ui/action-form';
import { Card } from '@/ui/primitives/card';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/ui/primitives/table';

export default async function WarehousesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations('inventory');
  const result = await withPageCtx((ctx) => listWarehouses(ctx));

  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-2xl font-semibold tracking-tight">{t('warehouses.title')}</h1>
      {result.ok ? (
        <Card className="gap-4 p-5">
            <div className="overflow-x-auto">
              <Table aria-label={t('warehouses.title')}>
                <TableHeader>
                  <TableRow>
                    <TableHead isRowHeader>{t('fields.code')}</TableHead>
                    <TableHead>{t('fields.name')}</TableHead>
                    <TableHead>{t('fields.wilaya_code')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {result.value.map((w) => (
                    <TableRow key={w.id}>
                      <TableCell>{w.code}</TableCell>
                      <TableCell className="break-words">{w.name}</TableCell>
                      <TableCell>{w.wilayaCode ?? '–'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
        </Card>
      ) : (
        <p role="alert" className="text-sm text-danger">{t('common.error')}</p>
      )}
      <section className="flex flex-col gap-4">
        <h2 className="text-base font-semibold">{t('warehouses.new')}</h2>
        <ActionForm
          action={createWarehouseForm}
          submitLabel={t('common.submit')}
          successMessage={t('warehouses.created')}
          fields={[
            { name: 'code', label: t('fields.code'), required: true, hint: t('warehouses.code_hint') },
            { name: 'name', label: t('fields.name'), required: true },
            { name: 'wilayaCode', label: t('fields.wilaya_code'), hint: '01–69' },
          ]}
        />
      </section>
    </div>
  );
}
