import Link from 'next/link';
import { ErrorToast } from '@/ui/feedback/error-toast';
import { toneForStatus } from '@/ui/blocks/status';
import { StatusChip } from '@/ui/blocks/tint';
import { formatDzd, type Cents } from '@/core/money';
import type { Invoice, InvoiceLine, InvoicePayment } from '../schema';
import { cancelInvoiceForm, postInvoiceForm, refundInvoiceForm, registerPaymentForm } from '../actions';
import { PAYMENT_METHODS } from '../service/invoices';
import { formatPercent, hasLineDiscount, netPayableCents, residualPayableCents } from '../service/math';
import { Field } from '@/ui/primitives/field';
import { Input } from '@/ui/primitives/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/primitives/select';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/ui/primitives/table';

type T = (key: string) => string;
export type Kind = 'customers' | 'vendors';
const btnCls = 'rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground min-h-11';
const ghostCls = 'rounded-2xl border border-separator px-4 py-2 text-sm min-h-11 inline-flex items-center';

export interface ListRow {
  id: string; number: string | null; date: string; partnerName: string; totalCents: Cents; state: string; paymentState: string; type: string;
}

export function InvoiceList({ rows, kind, locale, t, newHref }: { rows: ListRow[]; kind: Kind; locale: string; t: T; newHref: string }) {
  const base = `/${locale}/invoicing/${kind}`;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <Link href={newHref} className={btnCls}>{kind === 'customers' ? t('list.new') : t('list.newVendor')}</Link>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">{t('list.empty')}</p>
      ) : (
        <Table aria-label={t(`list.${kind}`)}>
          <TableHeader>
            <TableRow>
              <TableHead isRowHeader>{t('list.col.number')}</TableHead>
              <TableHead>{t('list.col.date')}</TableHead>
              <TableHead>{t('list.col.partner')}</TableHead>
              <TableHead>{t('list.col.total')}</TableHead>
              <TableHead>{t('list.col.state')}</TableHead>
              <TableHead>{t('list.col.payment')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell><Link className="underline" href={`${base}/${r.id}`}>{r.number ?? `#${r.id.slice(0, 8)}`}</Link></TableCell>
                <TableCell>{r.date}</TableCell>
                <TableCell>{r.partnerName}</TableCell>
                <TableCell>{formatDzd(r.totalCents, locale as 'fr' | 'ar' | 'en')}</TableCell>
                <TableCell><StatusChip tint={toneForStatus(r.state)}>{t(`state.${r.state}`)}</StatusChip></TableCell>
                <TableCell><StatusChip tint={toneForStatus(r.paymentState)}>{t(`payment.${r.paymentState}`)}</StatusChip></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

export function InvoiceDetail({
  invoice, lines, payments, kind, locale, t, error, partnerName, sellerLabel,
}: {
  invoice: Invoice; lines: InvoiceLine[]; payments: InvoicePayment[]; kind: Kind; locale: string; t: T;
  error?: string; partnerName: string; sellerLabel?: string;
}) {
  const fmt = (c: Cents) => formatDzd(c, locale as 'fr' | 'ar' | 'en');
  // Retenue à la source reduces what is payable to the supplier. ⚠ needs accountant verification
  const netPayable = netPayableCents(invoice.totalCents, invoice.withholdingCents);
  const residual = residualPayableCents(netPayable, invoice.paidCents);
  const kindHref = `/${locale}/invoicing/${kind}`;
  const isDraft = invoice.state === 'draft';
  const isPosted = invoice.state === 'posted';
  const isInvoice = invoice.type === 'out_invoice' || invoice.type === 'in_invoice';
  const showDiscount = lines.some((l) => hasLineDiscount(String(l.discountRate)));
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">{invoice.number ?? t('detail.title')}</h1>
          <p className="text-sm text-muted">{t(`type.${invoice.type}`)} · {partnerName} · {invoice.date}</p>
          {sellerLabel ? <p className="text-xs text-muted">{sellerLabel}</p> : null}
          <p className="flex flex-wrap items-center gap-2 text-sm"><StatusChip tint={toneForStatus(invoice.state)}>{t(`state.${invoice.state}`)}</StatusChip><StatusChip tint={toneForStatus(invoice.paymentState)}>{t(`payment.${invoice.paymentState}`)}</StatusChip></p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isDraft && isInvoice ? <Link href={`/${locale}/invoicing/${kind}/${invoice.id}/edit`} className={ghostCls}>{t('detail.edit')}</Link> : null}
          {isDraft ? (
            <>
              <form action={postInvoiceForm}><input type="hidden" name="id" value={invoice.id} /><input type="hidden" name="kind" value={kind} /><button className={btnCls}>{t('detail.post')}</button></form>
              <form action={cancelInvoiceForm}><input type="hidden" name="id" value={invoice.id} /><input type="hidden" name="kind" value={kind} /><button className={ghostCls}>{t('detail.cancel')}</button></form>
            </>
          ) : null}
          {isPosted && isInvoice ? (
            <form action={refundInvoiceForm}><input type="hidden" name="id" value={invoice.id} /><input type="hidden" name="kind" value={kind} /><button className={ghostCls}>{t('detail.refund')}</button></form>
          ) : null}
          {isPosted ? <Link href={`/${locale}/invoicing/print/${invoice.id}`} className={ghostCls}>{t('detail.print')}</Link> : null}
        </div>
      </div>
      {error ? <><p role="alert" className="text-sm text-danger">{t(`error.${error}`)}</p><ErrorToast message={t(`error.${error}`)} /></> : null}

      <Table aria-label={t('detail.title')}>
        <TableHeader><TableRow><TableHead isRowHeader>{t('form.description')}</TableHead><TableHead>{t('form.quantity')}</TableHead><TableHead>{t('form.unitPrice')}</TableHead>{showDiscount ? <TableHead>{t('form.discount')}</TableHead> : null}</TableRow></TableHeader>
        <TableBody>
          {lines.map((l) => (
            <TableRow key={l.id}><TableCell>{l.description}</TableCell><TableCell>{String(l.quantity)}</TableCell><TableCell>{fmt(l.unitPriceCents)}</TableCell>{showDiscount ? <TableCell>{formatPercent(String(l.discountRate))}</TableCell> : null}</TableRow>
          ))}
        </TableBody>
      </Table>

      <dl className="grid max-w-sm grid-cols-2 gap-1 text-sm">
        <dt>{t('detail.untaxed')}</dt><dd className="text-end">{fmt(invoice.untaxedCents)}</dd>
        <dt>{t('detail.tax')}</dt><dd className="text-end">{fmt(invoice.taxCents)}</dd>
        <dt>{t('detail.stamp')}</dt><dd className="text-end">{fmt(invoice.stampCents)}</dd>
        <dt className="font-semibold">{t('detail.total')}</dt><dd className="text-end font-semibold">{fmt(invoice.totalCents)}</dd>
        {invoice.withholdingCents > BigInt(0) ? (
          <>
            <dt>{t('detail.withholding')}</dt><dd className="text-end">{fmt(invoice.withholdingCents)}</dd>
            <dt className="font-semibold">{t('detail.netPayable')}</dt><dd className="text-end font-semibold">{fmt(netPayable)}</dd>
          </>
        ) : null}
        <dt>{t('detail.paid')}</dt><dd className="text-end">{fmt(invoice.paidCents)}</dd>
        <dt>{t('detail.residual')}</dt><dd className="text-end">{fmt(residual)}</dd>
      </dl>

      {isPosted && residual > BigInt(0) ? (
        <form action={registerPaymentForm} className="flex max-w-xl flex-col gap-3 rounded-2xl bg-surface-secondary p-4">
          <h2 className="font-medium">{t('detail.payment.title')}</h2>
          <input type="hidden" name="id" value={invoice.id} />
          <input type="hidden" name="kind" value={kind} />
          <Field label={t('detail.payment.amount')}>
            <Input name="amount" required inputMode="decimal" defaultValue={(Number(residual) / 100).toFixed(2)} />
          </Field>
          <Select name="method" label={t('detail.payment.method')} defaultValue={PAYMENT_METHODS[0]}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {PAYMENT_METHODS.map((m) => <SelectItem key={m} value={m}>{t(`method.${m}`)}</SelectItem>)}
            </SelectContent>
          </Select>
          <Field label={t('detail.payment.date')}>
            <Input type="date" name="date" />
          </Field>
          <Field label={t('detail.payment.reference')}>
            <Input name="reference" maxLength={100} />
          </Field>
          <button className={btnCls}>{t('detail.payment.submit')}</button>
        </form>
      ) : null}

      <section id="payments" className="flex flex-col gap-2">
        <h2 className="font-medium">{t('detail.payments')}</h2>
        {payments.length === 0 ? <p className="text-sm text-muted">{t('detail.noPayments')}</p> : (
          <ul className="text-sm">
            {payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-2">
                <span>{p.date} · {t(`method.${p.method}`)} · {fmt(p.amountCents)}{p.reference ? ` · ${p.reference}` : ''}</span>
                <Link href={`/${locale}/invoicing/payments/${p.id}/print`} target="_blank" className="underline">{t('detail.printReceipt')}</Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <Link href={kindHref} className="text-sm underline">{t('list.' + kind)}</Link>
    </div>
  );
}
