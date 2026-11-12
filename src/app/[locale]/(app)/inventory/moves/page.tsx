import Link from 'next/link';
import { getLocale, getTranslations, setRequestLocale } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';
import { withPageCtx } from '@/core/actions/page-ctx';
import { routing } from '@/i18n/routing';
import { validateMoveForm } from '@/modules/inventory/actions';
import { listMoves } from '@/modules/inventory/service/moves';
import { Button, buttonVariants } from '@/ui/primitives/button';
import { cn } from '@/ui/lib/cn';
import { Card } from '@/ui/primitives/card';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/ui/primitives/table';

export default async function MovesPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ f_productId?: string; f_sourceId?: string }>;
}) {
  const { locale } = await params;
  const { f_productId, f_sourceId } = await searchParams;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations('inventory');
  const currentLocale = await getLocale();
  const result = await withPageCtx((ctx) =>
    listMoves(ctx, { productId: f_productId, sourceId: f_sourceId }),
  );

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">{t('moves.title')}</h1>
        <Link href={`/${currentLocale}/inventory/moves/new`} className={cn(buttonVariants())}>
          {t('moves.new')}
        </Link>
      </header>
      {result.ok ? (
        result.value.length === 0 ? (
          <p className="text-sm text-muted">{t('common.empty')}</p>
        ) : (
          <Card className="gap-4 p-5">
              <div className="overflow-x-auto">
                <Table aria-label={t('moves.title')}>
                  <TableHeader>
                    <TableRow>
                      <TableHead isRowHeader>{t('fields.reference')}</TableHead>
                      <TableHead>{t('fields.product')}</TableHead>
                      <TableHead className="text-end">{t('fields.quantity')}</TableHead>
                      <TableHead>{t('fields.from')} → {t('fields.to')}</TableHead>
                      <TableHead>{t('fields.state')}</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {result.value.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell>
                          <Link href={`/${currentLocale}/inventory/moves/${row.id}`} className="hover:underline">
                            {row.reference}
                          </Link>
                        </TableCell>
                        <TableCell className="break-words">{row.productName}</TableCell>
                        <TableCell className="text-end">{row.quantity}</TableCell>
                        <TableCell className="break-words">
                          {row.fromLocationName} → {row.toLocationName}
                        </TableCell>
                        <TableCell>{t(`options.state.${row.state}`)}</TableCell>
                        <TableCell>
                          {row.state === 'draft' ? (
                            <form action={validateMoveForm}>
                              <input type="hidden" name="id" value={row.id} />
                              <Button type="submit" variant="outline" size="sm">
                                {t('moves.validate')}
                              </Button>
                            </form>
                          ) : null}
                        </TableCell>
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
