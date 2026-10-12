import Link from 'next/link';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';
import { routing } from '@/i18n/routing';
import { withPageCtx } from '@/core/actions/page-ctx';
import { productEntity } from '@/modules/products/entities';
import { getProduct } from '@/modules/products/service/products';
import { listCategories } from '@/modules/products/service/categories';
import { uomOptions } from '@/modules/products/service/uoms';
import { taxOptions } from '@/modules/l10n_dz/service/taxes';
import { fileUrl } from '@/core/files/service';
import { updateProductFormAction } from '@/modules/products/actions';
import { RecordForm } from '@/ui/views/record-form';
import { RelatedLinks } from '@/ui/views/related-links';
import { categoryIdParam, toFormValues } from '../_lib';
import { AddCategoryForm } from '../_components/add-category-form';
import { Chatter } from '@/modules/chatter/ui/chatter';
import { stockByWarehouse } from '@/modules/inventory/service/stock';
import { toMilli, fromMilli } from '@/modules/inventory/service/quantity';
import { formatDzd, type Cents } from '@/core/money';
import { buttonVariants } from '@/ui/primitives/button';
import { cn } from '@/ui/lib/cn';
import { ProductImageForm } from '../_components/product-image-form';

export default async function EditProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const selectedCategory = categoryIdParam((await searchParams).category);
  const t = await getTranslations('products');
  const { product, categories, uoms, taxes, imageUrl, stock } = await withPageCtx(async (ctx) => {
    const p = await getProduct(ctx, id);
    const c = await listCategories(ctx);
    const u = await uomOptions(ctx);
    if (!p.ok) return { product: null, categories: [], uoms: [], taxes: [], imageUrl: null, stock: [] };
    if (!c.ok) throw new Error(c.error.code);
    if (!u.ok) throw new Error(u.error.code);
    const img = typeof p.value.imageFileId === 'string' ? await fileUrl(ctx, p.value.imageFileId, 300) : null;
    const st = await stockByWarehouse(ctx, id);
    if (!st.ok) throw new Error(st.error.code);
    return {
      product: p.value,
      categories: c.value,
      uoms: u.value,
      taxes: await taxOptions(ctx),
      imageUrl: img?.ok ? img.value : null,
      stock: st.value,
    };
  });
  if (!product) notFound();

  const money = locale as 'fr' | 'ar' | 'en';
  const stockTotal = stock.reduce((acc, r) => acc + (toMilli(r.onHand) ?? 0n), 0n);
  const reservedTotal = stock.reduce((acc, r) => acc + (toMilli(r.reserved) ?? 0n), 0n);
  const availableTotal = stock.reduce((acc, r) => acc + (toMilli(r.available) ?? 0n), 0n);
  // CMUP (weighted average cost) once there has been a receipt, otherwise the product cost.
  const costRaw = product.avgCostCents ?? product.costCents;
  const unitCost = (typeof costRaw === 'bigint' ? costRaw : BigInt(String(costRaw))) as Cents;
  const stockValue = ((stockTotal * unitCost) / 1000n) as Cents;

  const values = toFormValues(product);
  if (selectedCategory) values.categoryId = selectedCategory;

  return (
    <div className="flex flex-col gap-4 p-4">
      <h1 className="text-xl font-semibold">{t('product.edit')}</h1>
      <RelatedLinks source="products.product" id={id} />
      <section aria-labelledby="stock-panel" className="flex flex-col gap-3 rounded-md border p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="stock-panel" className="text-base font-semibold">{t('product.stock.title')}</h2>
          <Link href={`/${locale}/inventory/moves`} className={cn(buttonVariants({ size: 'sm', variant: 'outline' }))}>
            {t('product.stock.moves')}
          </Link>
        </div>
        <dl className="grid grid-cols-2 gap-3 text-sm md:grid-cols-5">
          <div><dt className="text-muted-foreground">{t('product.stock.onHand')}</dt><dd className="tabular-nums">{fromMilli(stockTotal)}</dd></div>
          <div><dt className="text-muted-foreground">{t('product.stock.reserved')}</dt><dd className="tabular-nums">{fromMilli(reservedTotal)}</dd></div>
          <div><dt className="text-muted-foreground">{t('product.stock.available')}</dt><dd className="tabular-nums">{fromMilli(availableTotal)}</dd></div>
          <div><dt className="text-muted-foreground">{t('product.stock.avgCost')}</dt><dd className="tabular-nums">{formatDzd(unitCost, money)}</dd></div>
          <div><dt className="text-muted-foreground">{t('product.stock.value')}</dt><dd className="tabular-nums">{formatDzd(stockValue, money)}</dd></div>
        </dl>
        {stock.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('product.stock.none')}</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-start text-muted-foreground">
              <tr>
                <th className="py-1 text-start font-medium">{t('product.stock.warehouse')}</th>
                <th className="py-1 text-end font-medium">{t('product.stock.onHand')}</th>
                <th className="py-1 text-end font-medium">{t('product.stock.reserved')}</th>
                <th className="py-1 text-end font-medium">{t('product.stock.available')}</th>
              </tr>
            </thead>
            <tbody>
              {stock.map((r) => (
                <tr key={r.warehouseId} className="border-t">
                  <td className="py-1 break-words">{r.warehouseName}</td>
                  <td className="py-1 text-end tabular-nums">{r.onHand}</td>
                  <td className="py-1 text-end tabular-nums">{r.reserved}</td>
                  <td className="py-1 text-end tabular-nums">{r.available}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <AddCategoryForm />
      <RecordForm
        key={selectedCategory ?? 'saved'}
        entity={productEntity}
        action={updateProductFormAction}
        values={values}
        hidden={{ id }}
        relationOptions={{
          categoryId: categories.map((c) => ({ value: c.id, label: c.name })),
          uomId: uoms,
          defaultTaxId: taxes,
          purchaseTaxId: taxes,
        }}
      />
      <section className="flex max-w-xl flex-col gap-3">
        {imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={imageUrl} alt="" width={160} height={160} loading="lazy" className="size-40 rounded-md border object-cover" />
        ) : null}
        <ProductImageForm productId={id} hasImage={imageUrl !== null} />
      </section>
      <section aria-labelledby="product-activity" className="flex flex-col gap-3">
        <h2 id="product-activity" className="text-base font-semibold">{t('product.activity')}</h2>
        <Chatter entity="products.product" recordId={id} />
      </section>
    </div>
  );
}
