import Link from 'next/link';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';
import { routing } from '@/i18n/routing';
import { withPageCtx } from '@/core/actions/page-ctx';
import { parseListQuery } from '@/core/entities/list-query';
import { can } from '@/core/perms';
import { dealerEntity } from '@/modules/platform/dealer-entity';
import { DEALER_WRITE, listDealers } from '@/modules/platform/service/dealers';
import { DataList } from '@/ui/views/data-list';
import { buttonVariants } from '@/ui/primitives/button';
import { cn } from '@/ui/lib/cn';

// Owners and admins manage dealers (platform.dealer.write). Dealer users never reach this page.
export default async function DealersPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const query = parseListQuery(await searchParams, dealerEntity);
  const t = await getTranslations('dealers');
  const result = await withPageCtx(async (ctx) => {
    if (!can(ctx.perms, DEALER_WRITE)) return null;
    const r = await listDealers(ctx, query);
    if (!r.ok) throw new Error(r.error.code);
    return r.value;
  });
  if (!result) notFound();

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">{t('title')}</h1>
      <DataList
        label={t('title')}
        entity={dealerEntity}
        result={result}
        query={query}
        basePath={`/${locale}/settings/dealers`}
        rowHref={(r) => `/${locale}/settings/dealers/${r.id}`}
        actions={
          <Link href={`/${locale}/settings/dealers/new`} className={cn(buttonVariants({ size: 'sm' }))}>
            {t('new')}
          </Link>
        }
      />
    </div>
  );
}
