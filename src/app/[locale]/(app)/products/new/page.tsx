import { getTranslations, setRequestLocale } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';
import { routing } from '@/i18n/routing';
import { withPageCtx } from '@/core/actions/page-ctx';
import { productEntity } from '@/modules/products/entities';
import { listCategories } from '@/modules/products/service/categories';
import { uomOptions } from '@/modules/products/service/uoms';
import { createProductFormAction } from '@/modules/products/actions';
import { can } from '@/core/perms';
import { RecordForm } from '@/ui/views/record-form';
import { categoryIdParam } from '../_lib';
import { AddCategoryForm } from '../_components/add-category-form';

/** Dealer view of the product form: no storefront publish toggle. */
const withoutPublished = { ...productEntity, fields: productEntity.fields.filter((f) => f.name !== 'published') };

export default async function NewProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const selectedCategory = categoryIdParam((await searchParams).category);
  const t = await getTranslations('products');
  const { categories, uoms, canAddCategory, canPublish } = await withPageCtx(async (ctx) => {
    const c = await listCategories(ctx);
    const u = await uomOptions(ctx);
    if (!c.ok) throw new Error(c.error.code);
    if (!u.ok) throw new Error(u.error.code);
    // Dealers cannot publish: the service forces unpublished and pending on their writes, so the field is hidden.
    return { categories: c.value, uoms: u.value, canAddCategory: can(ctx.perms, 'products.category.write'), canPublish: ctx.dealerId === null };
  }, { allowDealer: true });

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">{t('product.new')}</h1>
      {canAddCategory ? <AddCategoryForm /> : null}
      <RecordForm
        key={selectedCategory ?? 'none'}
        entity={canPublish ? productEntity : withoutPublished}
        action={createProductFormAction}
        values={{ active: true, trackStock: false, categoryId: selectedCategory ?? null }}
        relationOptions={{
          categoryId: categories.map((c) => ({ value: c.id, label: c.name })),
          uomId: uoms,
        }}
      />
    </div>
  );
}
