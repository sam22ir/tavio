import { getTranslations, setRequestLocale } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';
import { withPageCtx } from '@/core/actions/page-ctx';
import { routing } from '@/i18n/routing';
import { addSupplierForm } from '@/modules/purchases/actions';
import { listProductSuppliers, productSupplierOptions } from '@/modules/purchases/service/product-suppliers';
import { Button } from '@/ui/primitives/button';
import { Input } from '@/ui/primitives/input';
import { Card } from '@/ui/primitives/card';
import { Field } from '@/ui/primitives/field';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/primitives/select';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/ui/primitives/table';

export default async function PurchaseSuppliersPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const t = await getTranslations('purchases');
  const tr = await getTranslations();
  const rawError = (await searchParams).error;
  const errorCode = typeof rawError === 'string' ? rawError : undefined;

  const [rows, options] = await withPageCtx(async (ctx) => [
    await listProductSuppliers(ctx),
    await productSupplierOptions(ctx),
  ]);
  if (!rows.ok || !options.ok) {
    return (
      <div>
        <p role="alert" className="text-sm text-danger">{t('errors.internal')}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">{t('suppliers.title')}</h1>
      {errorCode ? (
        <p role="alert" className="text-sm text-danger">
          {tr(`purchases.errors.${errorCode.toLowerCase()}`)}
        </p>
      ) : null}

      <div className="overflow-x-auto rounded-2xl border border-separator">
        <Table aria-label={t('suppliers.title')}>
          <TableHeader>
            <TableRow>
              <TableHead isRowHeader>{t('fields.product')}</TableHead>
              <TableHead>{t('fields.partner')}</TableHead>
              <TableHead className="text-end">{t('suppliers.sequence')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.value.map((r) => (
              <TableRow key={r.id}>
                <TableCell>{r.productName}</TableCell>
                <TableCell>{r.partnerName}</TableCell>
                <TableCell className="text-end">{r.sequence}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

            <Card className="gap-4 p-5">
 <form action={addSupplierForm} className="flex flex-col gap-3 sm:max-w-xl">
        <h2 className="text-base font-medium">{t('suppliers.add')}</h2>
        <Select name="productId" label={t('fields.product')} required defaultValue={options.value.products[0]?.value ?? ''}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            {options.value.products.map((p) => (
              <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select name="partnerId" label={t('fields.partner')} required defaultValue={options.value.suppliers[0]?.value ?? ''}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            {options.value.suppliers.map((s) => (
              <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Field label={t('suppliers.sequence')}>
          <Input name="sequence" inputMode="numeric" defaultValue="10" className="max-w-32" />
        </Field>
        <Button type="submit" className="min-h-11 sm:w-fit">{t('suppliers.save')}</Button>
      </form>
      </Card>
    </div>
  );
}
