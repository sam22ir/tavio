import { RelatedLinks } from '@/ui/views/related-links';
import Link from 'next/link';
import { ErrorToast } from '@/ui/feedback/error-toast';
import { getLocale, getTranslations, setRequestLocale } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';
import { withPageCtx } from '@/core/actions/page-ctx';
import { formatDzd } from '@/core/money';
import { routing } from '@/i18n/routing';
import { Chatter } from '@/modules/chatter/ui/chatter';
import { SourceContractLink } from '@/modules/purchases/ui/source-contract-link';
import { cancelOrderForm, confirmOrderForm, createBillForm, receiveOrderForm } from '@/modules/purchases/actions';
import { getOrder } from '@/modules/purchases/service/orders';
import { formatQty, parseQty, remainingQty } from '@/modules/purchases/service/math';
import { canBill, canCancel, canConfirm, canReceive } from '@/modules/purchases/service/state';
import { Button } from '@/ui/primitives/button';
import { Input } from '@/ui/primitives/input';
import { Label } from '@/ui/primitives/label';
import { Card } from '@/ui/primitives/card';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/ui/primitives/table';

type Locale = 'fr' | 'ar' | 'en';

export default async function PurchaseOrderDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const t = await getTranslations('purchases');
  const tr = await getTranslations();
  const currentLocale = (await getLocale()) as Locale;
  const listHref = `/${currentLocale}/purchases`;
  const rawError = (await searchParams).error;
  const errorCode = typeof rawError === 'string' ? rawError : undefined;

  const result = await withPageCtx((ctx) => getOrder(ctx, id));
  if (!result.ok) {
    if (result.error.code === 'NOT_FOUND') notFound();
    return (
      <div>
        <p role="alert" className="text-sm text-danger">{t('errors.internal')}</p>
      </div>
    );
  }
  const { order, partnerName, lines, bills } = result.value;
  const anyReceived = lines.some((l) => (parseQty(l.receivedQty) ?? BigInt(0)) > BigInt(0));
  const dateFmt = new Intl.DateTimeFormat(currentLocale, { dateStyle: 'medium', timeZone: 'Africa/Algiers' });

  return (
    <div className="flex flex-col gap-6">
      <Link href={listHref} className="text-sm text-muted hover:underline">
        ← {t('order.title')}
      </Link>

      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight break-words">{order.number ?? t('order.draft')}</h1>
        <div className="flex flex-wrap items-center gap-3 text-sm text-muted">
          <span>{partnerName}</span>
          <span>·</span>
          <span>{t(`state.${order.state}`)}</span>
          <span>·</span>
          <span>{dateFmt.format(new Date(`${order.orderDate}T00:00:00Z`))}</span>
          {order.billed ? <span>· {t('order.billed')}</span> : null}
        </div>
      </header>
      <RelatedLinks source="purchases.order" id={id} />

      <Link href={`/${locale}/purchases/${id}/print`} target="_blank" className="w-fit text-sm font-medium underline">
        {t('order.print')}
      </Link>

      <SourceContractLink locale={locale} sourceEntity={order.sourceEntity} sourceId={order.sourceId} />

      {errorCode ? (
        <>
          <p role="alert" className="text-sm text-danger">
            {tr(`purchases.errors.${errorCode.toLowerCase()}`)}
          </p>
          <ErrorToast message={tr(`purchases.errors.${errorCode.toLowerCase()}`)} />
        </>
      ) : null}

      <div className="flex flex-wrap gap-3">
        {canConfirm(order.state) ? (
          <form action={confirmOrderForm}>
            <input type="hidden" name="id" value={id} />
            <Button type="submit" className="min-h-11">{t('order.actions.confirm')}</Button>
          </form>
        ) : null}
        {canBill(order.state, lines) ? (
          <form action={createBillForm}>
            <input type="hidden" name="id" value={id} />
            <Button type="submit" variant="outline" className="min-h-11">{t('order.actions.bill')}</Button>
          </form>
        ) : null}
        {canCancel(order.state, anyReceived) ? (
          <form action={cancelOrderForm}>
            <input type="hidden" name="id" value={id} />
            <Button type="submit" variant="destructive" className="min-h-11">{t('order.actions.cancel')}</Button>
          </form>
        ) : null}
      </div>

      <Card className="gap-4 p-5">
          <div className="overflow-x-auto">
            <Table aria-label={t('order.title')}>
              <TableHeader>
                <TableRow>
                  <TableHead isRowHeader>{t('fields.description')}</TableHead>
                  <TableHead className="text-end">{t('fields.quantity')}</TableHead>
                  <TableHead className="text-end">{t('fields.received')}</TableHead>
                  <TableHead className="text-end">{t('fields.billed')}</TableHead>
                  <TableHead className="text-end">{t('fields.unitPrice')}</TableHead>
                  <TableHead className="text-end">{t('fields.total')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell>{l.description}</TableCell>
                    <TableCell className="text-end">{l.quantity}</TableCell>
                    <TableCell className="text-end">{l.receivedQty}</TableCell>
                    <TableCell className="text-end">{l.billedQty}</TableCell>
                    <TableCell className="text-end">{formatDzd(l.unitPriceCents, currentLocale)}</TableCell>
                    <TableCell className="text-end">{formatDzd(l.subtotalCents + l.taxCents, currentLocale)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
      </Card>

      <dl className="grid w-full max-w-sm grid-cols-2 gap-2 text-sm sm:ms-auto">
        <dt className="text-muted">{t('fields.untaxed')}</dt>
        <dd className="text-end tabular-nums">{formatDzd(order.untaxedCents, currentLocale)}</dd>
        <dt className="text-muted">{t('fields.tax')}</dt>
        <dd className="text-end tabular-nums">{formatDzd(order.taxCents, currentLocale)}</dd>
        <dt className="font-medium">{t('fields.total')}</dt>
        <dd className="text-end font-medium tabular-nums">{formatDzd(order.totalCents, currentLocale)}</dd>
      </dl>

      <Card className="p-5 gap-3">
        <h2 className="text-base font-medium">{t('bills.title')}</h2>
        {bills.length === 0 ? (
          <p className="text-sm text-muted">{t('bills.empty')}</p>
        ) : (
            <div className="flex flex-col gap-4">
              <div className="overflow-x-auto">
                <Table aria-label={t('bills.title')}>
                  <TableHeader>
                    <TableRow>
                      <TableHead isRowHeader>{t('bills.number')}</TableHead>
                      <TableHead>{t('bills.date')}</TableHead>
                      <TableHead>{t('bills.state')}</TableHead>
                      <TableHead className="text-end">{t('bills.amount')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {bills.map((b) => (
                      <TableRow key={b.id}>
                        <TableCell>
                          <Link href={`/${currentLocale}/invoicing/vendors/${b.id}`} className="text-primary hover:underline">
                            {b.number ?? t('bills.draftNumber')}
                          </Link>
                        </TableCell>
                        <TableCell>{dateFmt.format(new Date(`${b.date}T00:00:00Z`))}</TableCell>
                        <TableCell>{t(`bills.states.${b.state}`)}</TableCell>
                        <TableCell className="text-end">{formatDzd(b.totalCents, currentLocale)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
        )}
      </Card>

      {canReceive(order.state) ? (
        <section className="flex flex-col gap-3 rounded-2xl bg-surface-secondary p-4">
          <h2 className="text-base font-medium">{t('order.receive.title')}</h2>
          <form action={receiveOrderForm} className="flex flex-col gap-3">
            <input type="hidden" name="id" value={id} />
            {lines
              .filter((l) => remainingQty(l.quantity, l.receivedQty) > BigInt(0))
              .map((l) => (
                <div key={l.id} className="flex flex-col gap-1.5">
                  <Label htmlFor={`qty-${l.id}`}>
                    {l.description} · {t('order.receive.remaining')}{' '}
                    {formatQty(remainingQty(l.quantity, l.receivedQty))}
                  </Label>
                  <Input id={`qty-${l.id}`} name={`qty-${l.id}`} inputMode="decimal" placeholder="0.000" className="h-11 max-w-xs" />
                </div>
              ))}
            <div className="flex flex-wrap gap-3">
              <Button type="submit" name="mode" value="partial" className="min-h-11">
                {t('order.receive.partial')}
              </Button>
              <Button type="submit" name="mode" value="all" variant="outline" className="min-h-11">
                {t('order.receive.all')}
              </Button>
            </div>
          </form>
        </section>
      ) : null}

      <Chatter entity="purchases.order" recordId={id} />
    </div>
  );
}
