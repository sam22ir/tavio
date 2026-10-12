'use client';

import { toast } from 'sonner';
import { useState, useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { formatDzd, type Cents } from '@/core/money';
import { Button } from '@/ui/primitives/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/ui/primitives/dialog';
import { Input } from '@/ui/primitives/input';
import { TicketLayout } from '@/ui/print/ticket-layout';
import { ticketLabels } from '@/ui/print/labels';
import type { CompanyIdentity } from '@/ui/print/document-layout';
import { refundOrderAct, returnableOrderAct, searchSalesAct, type WireReturnableOrder, type WireSale } from '../actions';
import { lineAmounts, parseQuantityMilli } from '../service/totals';
import { posErrorKey } from './error-key';

type PayMethod = 'cash' | 'cib' | 'edahabia';

function methodKey(method: string): PayMethod {
  if (method === 'cash' || method === 'cib') return method;
  return 'edahabia';
}

interface RefundTicket {
  number: string;
  method: PayMethod;
  totalCents: Cents;
  lines: { name: string; count: number; lineCents: Cents }[];
  vatLines: { ratePercent: string; baseCents: Cents; taxCents: Cents }[];
}

/** Returns (retour) of part of a paid sale, from today's tickets or a ticket number search. */
export function ReturnsDialog({ company }: { company: CompanyIdentity }) {
  const t = useTranslations('pos');
  const tPrint = useTranslations('print');
  const locale = useLocale() as 'fr' | 'ar' | 'en';
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [sales, setSales] = useState<WireSale[]>([]);
  const [order, setOrder] = useState<WireReturnableOrder | null>(null);
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [ticket, setTicket] = useState<RefundTicket | null>(null);
  const [pending, startTransition] = useTransition();

  const money = (c: Cents): string => formatDzd(c, locale);

  function fail(code: string): void {
    const text = t(`errors.${posErrorKey(code)}`);
    setError(text);
    toast.error(text);
  }

  function load(term: string): void {
    startTransition(async () => {
      const r = await searchSalesAct({ search: term });
      if (!r.ok) return fail(r.error.message);
      setSales(r.value);
    });
  }

  function choose(id: string): void {
    setError(null);
    startTransition(async () => {
      const r = await returnableOrderAct({ orderId: id });
      if (!r.ok) return fail(r.error.message);
      setOrder(r.value);
      setQuantities({});
      setTicket(null);
    });
  }

  function submit(): void {
    if (!order) return;
    const requested = order.lines.flatMap((l) => {
      const raw = quantities[l.lineId] ?? '';
      const milli = parseQuantityMilli(raw);
      return milli === null ? [] : [{ line: l, raw, milli }];
    });
    if (requested.length === 0) return fail('INVALID_QUANTITY');
    const tooMany = requested.some((r) => {
      const left = parseQuantityMilli(r.line.returnableQuantity);
      return left === null || r.milli > left;
    });
    if (tooMany) return fail('QUANTITY_EXCEEDS_RETURNABLE');

    setError(null);
    startTransition(async () => {
      const r = await refundOrderAct({
        orderId: order.id,
        lines: requested.map((x) => ({ lineId: x.line.lineId, quantity: x.raw.trim() })),
      });
      if (!r.ok) return fail(r.error.message);

      // Ticket figures use the same arithmetic as the server. The server result is authoritative for the total.
      const priced = requested.map((x) => {
        const amounts = lineAmounts({
          unitPriceCents: BigInt(x.line.unitPriceCents),
          quantityMilli: x.milli,
          taxRate: x.line.taxRate,
          discountPercent: x.line.discountPercent,
        });
        return {
          name: x.line.description,
          count: Number(x.raw),
          taxRate: x.line.taxRate,
          subtotalCents: amounts?.subtotalCents ?? BigInt(0),
          taxCents: amounts?.taxCents ?? BigInt(0),
        };
      });
      setTicket({
        number: r.value.number,
        method: methodKey(r.value.method),
        totalCents: BigInt(r.value.totalCents),
        lines: priced.map((p) => ({ name: p.name, count: p.count, lineCents: p.subtotalCents + p.taxCents })),
        vatLines: priced.map((p) => ({ ratePercent: String(Number(p.taxRate)), baseCents: p.subtotalCents, taxCents: p.taxCents })),
      });
      toast.success(t('returns.done'));
      setOrder(null);
      setQuantities({});
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setOrder(null);
          setTicket(null);
          setError(null);
          load('');
        }
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="min-h-11">
          {t('sale.returns')}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('returns.title')}</DialogTitle>
          <DialogDescription>{t('returns.help')}</DialogDescription>
        </DialogHeader>

        {ticket ? (
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium">{t('returns.done')}</p>
            <p className="text-sm">
              {t('returns.refundTotal')}: <span className="tabular-nums">{money(ticket.totalCents)}</span>
            </p>
            <Button type="button" variant="outline" className="min-h-11" onClick={() => window.print()}>
              {t('sale.print')}
            </Button>
            <div className="pos-ticket">
              <TicketLayout
                locale={locale}
                labels={{ ...ticketLabels((k) => tPrint(k)), ticket: t('refund.ticketTitle') }}
                company={company}
                number={ticket.number}
                date={new Date().toISOString().slice(0, 10)}
                lines={ticket.lines}
                vatLines={ticket.vatLines}
                totalCents={ticket.totalCents}
                paymentLabel={t(`sale.payWith.${ticket.method}`)}
              />
            </div>
          </div>
        ) : order ? (
          <div className="flex flex-col gap-3">
            <p className="text-sm">
              {t('returns.ticket')}: <bdi>{order.number}</bdi>
            </p>
            <ul className="flex flex-col gap-2">
              {order.lines.map((l) => (
                <li key={l.lineId} className="flex flex-col gap-1 rounded-md border p-2">
                  <span className="text-sm font-medium">{l.description}</span>
                  <span className="text-xs text-muted-foreground">
                    {t('returns.sold')}: {l.soldQuantity} · {t('returns.returnable')}: {l.returnableQuantity}
                  </span>
                  <Input
                    inputMode="decimal"
                    value={quantities[l.lineId] ?? ''}
                    onChange={(e) => setQuantities((q) => ({ ...q, [l.lineId]: e.target.value }))}
                    placeholder="0"
                    aria-label={`${t('returns.qty')} ${l.description}`}
                    disabled={l.returnableQuantity === '0'}
                    className="min-h-11"
                  />
                </li>
              ))}
            </ul>
            <div className="flex gap-2">
              <Button type="button" variant="outline" className="min-h-11" onClick={() => setOrder(null)}>
                {t('session.back')}
              </Button>
              <Button type="button" className="min-h-11" disabled={pending} onClick={submit}>
                {t('returns.submit')}
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <Input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') load(search);
              }}
              placeholder={t('returns.search')}
              aria-label={t('returns.search')}
              className="min-h-11"
            />
            {sales.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('returns.none')}</p>
            ) : (
              <ul className="flex flex-col divide-y rounded-md border">
                {sales.map((s) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => choose(s.id)}
                      className="flex min-h-11 w-full items-center justify-between gap-2 p-3 text-start hover:bg-muted"
                    >
                      <bdi className="text-sm">{s.number}</bdi>
                      <span className="text-sm tabular-nums">{money(BigInt(s.totalCents))}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
