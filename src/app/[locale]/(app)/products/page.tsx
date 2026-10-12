import Link from 'next/link';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';
import { routing } from '@/i18n/routing';
import { withPageCtx } from '@/core/actions/page-ctx';
import { parseListQuery } from '@/core/entities/list-query';
import { productEntity } from '@/modules/products/entities';
import { listProducts } from '@/modules/products/service/products';
import { fileUrl } from '@/core/files/service';
import { DataList } from '@/ui/views/data-list';
import { buttonVariants } from '@/ui/primitives/button';
import { cn } from '@/ui/lib/cn';

export default async function ProductsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const ioT = await getTranslations('io.import');

  const query = parseListQuery(await searchParams, productEntity);
  const t = await getTranslations('products');
  const { result, thumbs } = await withPageCtx(async (ctx) => {
    const r = await listProducts(ctx, query);
    if (!r.ok) throw new Error(r.error.code);
    const urls: Record<string, string> = {};
    for (const row of r.value.rows) {
      if (typeof row.imageFileId !== 'string') continue;
      const u = await fileUrl(ctx, row.imageFileId, 300);
      if (u.ok) urls[String(row.id)] = u.value;
    }
    return { result: r, thumbs: urls };
  });

  return (
    <div className="flex flex-col gap-4 p-4">
      <h1 className="text-xl font-semibold">{t('product.title')}</h1>
      <DataList
        entity={productEntity}
        result={result.value}
        query={query}
        basePath={`/${locale}/products`}
        rowHref={(r) => `/${locale}/products/${r.id}`}
        leading={(r) =>
          thumbs[String(r.id)] ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumbs[String(r.id)]} alt="" width={40} height={40} loading="lazy" className="size-10 rounded object-cover" />
          ) : (
            <span aria-hidden className="block size-10 rounded bg-muted" />
          )
        }
        actions={
          <>
            <Link href={`/${locale}/import/products.product`} className={cn(buttonVariants({ size: 'sm', variant: 'outline' }))}>
              {ioT('button')}
            </Link>
            <Link href={`/${locale}/products/labels`} className={cn(buttonVariants({ size: 'sm', variant: 'outline' }))}>
              {t('labels.button')}
            </Link>
            <Link href={`/${locale}/products/new`} className={cn(buttonVariants({ size: 'sm' }))}>
              {t('product.new')}
            </Link>
          </>
        }
      />
    </div>
  );
}
