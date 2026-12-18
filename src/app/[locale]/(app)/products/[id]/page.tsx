import { getTranslations, setRequestLocale } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';
import { routing } from '@/i18n/routing';
import { withPageCtx } from '@/core/actions/page-ctx';
import { productEntity } from '@/modules/products/entities';
import { getProduct } from '@/modules/products/service/products';
import { listCategories } from '@/modules/products/service/categories';
import { uomOptions } from '@/modules/products/service/uoms';
import { reviewProductFormAction, updateProductFormAction } from '@/modules/products/actions';
import { can } from '@/core/perms';
import { RecordForm } from '@/ui/views/record-form';
import { RelatedLinks } from '@/ui/views/related-links';
import { categoryIdParam, toFormValues } from '../_lib';
import { buttonVariants } from '@/ui/primitives/button';
import { cn } from '@/ui/lib/cn';
import { AddCategoryForm } from '../_components/add-category-form';

/** Dealer view of the product form: no storefront publish toggle. */
const withoutPublished = { ...productEntity, fields: productEntity.fields.filter((f) => f.name !== 'published') };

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
  const { product, categories, uoms, canApprove, canAddCategory, canPublish } = await withPageCtx(async (ctx) => {
    const p = await getProduct(ctx, id);
    const c = await listCategories(ctx);
    const u = await uomOptions(ctx);
    const approve = can(ctx.perms, 'products.product.approve');
    const addCategory = can(ctx.perms, 'products.category.write');
    if (!p.ok) return { product: null, categories: [], uoms: [], canApprove: false, canAddCategory: false, canPublish: false };
    if (!c.ok) throw new Error(c.error.code);
    if (!u.ok) throw new Error(u.error.code);
    // Dealers cannot publish: the service forces unpublished and pending on their writes, so the field is hidden.
    return { product: p.value, categories: c.value, uoms: u.value, canApprove: approve, canAddCategory: addCategory, canPublish: ctx.dealerId === null };
  }, { allowDealer: true });
  if (!product) notFound();
  const reviewStatus = String(product.reviewStatus ?? 'approved');

  const values = toFormValues(product);
  if (selectedCategory) values.categoryId = selectedCategory;

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">{t('product.edit')}</h1>
      <RelatedLinks source="products.product" id={id} />
      <section className="flex flex-col gap-2 rounded-md border p-4">
        <p className="text-sm">
          <span className="font-medium">{t('fields.reviewStatus')}: </span>
          {t(`options.reviewStatus.${reviewStatus === 'pending' || reviewStatus === 'rejected' ? reviewStatus : 'approved'}`)}
        </p>
        {canApprove ? (
          <div className="flex flex-wrap gap-2">
            <form action={reviewProductFormAction}>
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="decision" value="approved" />
              <button type="submit" className={cn(buttonVariants({ size: 'sm' }))}>{t('review.approve')}</button>
            </form>
            <form action={reviewProductFormAction}>
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="decision" value="rejected" />
              <button type="submit" className={cn(buttonVariants({ size: 'sm', variant: 'outline' }))}>{t('review.reject')}</button>
            </form>
          </div>
        ) : null}
        {product.dealerId ? <p className="text-xs text-muted-foreground">{t('review.hint')}</p> : null}
      </section>
      {canAddCategory ? <AddCategoryForm /> : null}
      <RecordForm
        key={selectedCategory ?? 'saved'}
        entity={canPublish ? productEntity : withoutPublished}
        action={updateProductFormAction}
        values={values}
        hidden={{ id }}
        relationOptions={{
          categoryId: categories.map((c) => ({ value: c.id, label: c.name })),
          uomId: uoms,
        }}
      />
    </div>
  );
}
