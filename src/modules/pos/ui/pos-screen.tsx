'use client';

import { toast } from 'sonner';
import { useMemo, useRef, useState, useTransition, type KeyboardEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { formatDzd, parseDiscountRate, parseDzd, type Cents } from '@/core/money';
import { Button } from '@/ui/primitives/button';
import { TicketLayout } from '@/ui/print/ticket-layout';
import { ticketLabels } from '@/ui/print/labels';
import type { CompanyIdentity } from '@/ui/print/document-layout';
import { Input } from '@/ui/primitives/input';
import { invoiceOrderAct, lookupProductAct, payOrderAct, type WirePaidOrder, type WireProduct } from '../actions';
import { isScanEntry, parseScan } from '../scan';
import { changeDue, lineAmounts, orderTotals } from '../service/totals';
import { CashMovementDialog } from './cash-movement-dialog';
import { CloseSessionDialog } from './close-session-dialog';
import { posErrorKey } from './error-key';
import { ReturnsDialog } from './returns-dialog';

export interface PosProduct {
  id: string;
  name: string;
  priceCents: string;
  taxRate: string;
}

export interface PosCustomer {
  id: string;
  name: string;
}

type PayMethod = 'cash' | 'cib' | 'edahabia';

interface Receipt {
  orderId: string;
  number: string;
  method: PayMethod;
  totalCents: Cents;
  changeCents: Cents | null;
  customerName: string | null;
  invoiceable: boolean;
  invoiced: boolean;
  lines: { name: string; count: number; lineCents: Cents }[];
  vatLines: { ratePercent: string; baseCents: Cents; taxCents: Cents }[];
}

const MILLI_PER_UNIT = BigInt(1000);

export function PosScreen({
  sessionId,
  products,
  customers,
  company,
}: {
  sessionId: string;
  products: PosProduct[];
  customers: PosCustomer[];
  company: CompanyIdentity;
}) {
  const t = useTranslations('pos');
  const tPrint = useTranslations('print');
  const router = useRouter();
  const locale = useLocale() as 'fr' | 'ar' | 'en';
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [discounts, setDiscounts] = useState<Record<string, string>>({});
  const [customerId, setCustomerId] = useState('');
  const [scanned, setScanned] = useState<PosProduct[]>([]);
  const [tendered, setTendered] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [pending, startTransition] = useTransition();
  const keyTimes = useRef<number[]>([]);

  const known = useMemo(() => {
    const all = new Map(products.map((p) => [p.id, p]));
    for (const p of scanned) all.set(p.id, p);
    return all;
  }, [products, scanned]);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return term ? products.filter((p) => p.name.toLowerCase().includes(term)) : products;
  }, [products, search]);

  // Totals are shown with the same arithmetic the server uses. The server recomputes on payment.
  const cartLines = useMemo(() => {
    return Object.entries(cart)
      .filter(([, count]) => count > 0)
      .map(([id, count]) => {
        const p = known.get(id);
        if (!p) return null;
        const amounts = lineAmounts({
          unitPriceCents: BigInt(p.priceCents),
          quantityMilli: BigInt(count) * MILLI_PER_UNIT,
          taxRate: p.taxRate,
          discountPercent: discounts[id] ?? '',
        });
        if (amounts === null) return null;
        return { id, name: p.name, count, ...amounts, lineCents: amounts.subtotalCents + amounts.taxCents };
      })
      .filter((l): l is NonNullable<typeof l> => l !== null);
  }, [cart, known, discounts]);

  // A discount that does not parse (or is above 100) blocks payment until it is fixed.
  const invalidDiscount = Object.entries(cart).some(
    ([id, count]) => count > 0 && parseDiscountRate(discounts[id] ?? '') === null,
  );

  const totals = useMemo(() => orderTotals(cartLines), [cartLines]);
  const tenderedCents = tendered ? parseDzd(tendered) : null;
  const previewChange = tenderedCents === null ? null : changeDue(totals.totalCents, tenderedCents);

  function bump(id: string, delta: number): void {
    setCart((c) => {
      const next = Math.max(0, (c[id] ?? 0) + delta);
      const copy = { ...c, [id]: next };
      if (next === 0) delete copy[id];
      return copy;
    });
  }

  /** Keyboard-wedge scanner: a fast burst of keys ending with Enter. Exact barcode or SKU adds the product. */
  function onSearchKeyDown(e: KeyboardEvent<HTMLInputElement>): void {
    if (e.key === 'Enter') {
      const times = [...keyTimes.current, e.timeStamp];
      keyTimes.current = [];
      if (isScanEntry(times)) {
        e.preventDefault();
        void handleScan(search);
      }
      return;
    }
    if (e.key.length === 1) keyTimes.current.push(e.timeStamp);
  }

  async function handleScan(raw: string): Promise<void> {
    const { quantity, code } = parseScan(raw);
    const r = await lookupProductAct({ code });
    if (!r.ok) {
      setError(t(`errors.${posErrorKey(r.error.message)}`));
      return;
    }
    const found: WireProduct | null = r.value;
    if (!found) {
      toast.error(t('sale.scanNotFound'));
      setSearch(code);
      return;
    }
    setScanned((list) => (list.some((p) => p.id === found.id) ? list : [...list, found]));
    setCart((c) => ({ ...c, [found.id]: (c[found.id] ?? 0) + quantity }));
    setSearch('');
  }

  function pay(method: PayMethod): void {
    setError(null);
    const snapshot = cartLines;
    const payload = {
      sessionId,
      method,
      partnerId: customerId || undefined,
      lines: snapshot.map((l) => ({
        productId: l.id,
        quantity: String(l.count),
        discountPercent: discounts[l.id] || undefined,
      })),
      tendered: method === 'cash' && tendered ? tendered : undefined,
    };
    startTransition(async () => {
      const r = await payOrderAct(payload);
      if (!r.ok) {
        const text = t(`errors.${posErrorKey(r.error.message)}`);
        setError(text);
        toast.error(text);
        return;
      }
      const done: WirePaidOrder = r.value;
      const customer = customers.find((c) => c.id === customerId);
      setReceipt({
        orderId: done.orderId,
        number: done.number,
        method,
        totalCents: BigInt(done.totalCents),
        changeCents: done.changeCents === null ? null : BigInt(done.changeCents),
        customerName: customer?.name ?? null,
        invoiceable: customer !== undefined,
        invoiced: false,
        lines: snapshot.map((l) => ({ name: l.name, count: l.count, lineCents: l.lineCents })),
        vatLines: snapshot.map((l) => ({
          ratePercent: String(Number(known.get(l.id)?.taxRate ?? 0)),
          baseCents: l.subtotalCents,
          taxCents: l.taxCents,
        })),
      });
      setCart({});
      setDiscounts({});
      setCustomerId('');
      setTendered('');
      router.refresh();
    });
  }

  function invoice(): void {
    if (!receipt) return;
    startTransition(async () => {
      const r = await invoiceOrderAct({ orderId: receipt.orderId });
      if (!r.ok) {
        const text = t(`errors.${posErrorKey(r.error.message)}`);
        setError(text);
        toast.error(text);
        return;
      }
      setReceipt({ ...receipt, invoiced: true });
      toast.success(t('sale.invoiced'));
    });
  }

  const money = (c: Cents): string => formatDzd(c, locale);

  return (
    <div className="flex min-h-dvh flex-col gap-3 p-3 md:flex-row md:gap-4">
      <style>{`@media print {
        body * { visibility: hidden !important; }
        .pos-ticket, .pos-ticket * { visibility: visible !important; }
        .pos-ticket { position: absolute; inset-inline-start: 0; top: 0; width: 80mm; }
      }`}</style>

      <section className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-lg font-semibold">{t('sale.title')}</h1>
          <div className="flex flex-wrap gap-2">
            <ReturnsDialog company={company} />
            <CashMovementDialog sessionId={sessionId} />
            <CloseSessionDialog sessionId={sessionId} />
          </div>
        </div>
        <Input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={onSearchKeyDown}
          placeholder={t('sale.search')}
          aria-label={t('sale.search')}
          autoComplete="off"
          className="min-h-11"
        />
        {visible.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('sale.empty')}</p>
        ) : (
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {visible.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => bump(p.id, 1)}
                  className="flex min-h-11 w-full flex-col items-start gap-1 rounded-md border bg-card p-3 text-start"
                >
                  <span className="line-clamp-2 text-sm font-medium">{p.name}</span>
                  <span className="text-sm tabular-nums text-muted-foreground">
                    {money(BigInt(p.priceCents))}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <aside className="flex w-full flex-col gap-3 rounded-md border bg-card p-3 md:w-96 md:shrink-0">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">{t('sale.cart')}</h2>
          {cartLines.length > 0 ? (
            <Button type="button" variant="ghost" className="min-h-11" onClick={() => { setCart({}); setDiscounts({}); }}>
              {t('sale.clear')}
            </Button>
          ) : null}
        </div>

        {cartLines.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('sale.cartEmpty')}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {cartLines.map((l) => (
              <li key={l.id} className="flex flex-col gap-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 flex-1 truncate text-sm">{l.name}</span>
                  <div className="flex items-center gap-1">
                    <Button type="button" variant="outline" className="min-h-11 min-w-11" aria-label={t('sale.qtyDecrease')} onClick={() => bump(l.id, -1)}>
                      −
                    </Button>
                    <span className="min-w-8 text-center tabular-nums">{l.count}</span>
                    <Button type="button" variant="outline" className="min-h-11 min-w-11" aria-label={t('sale.qtyIncrease')} onClick={() => bump(l.id, 1)}>
                      +
                    </Button>
                  </div>
                </div>
                <label className="flex items-center justify-end gap-2 text-xs text-muted-foreground">
                  {t('sale.discount')}
                  <Input
                    inputMode="decimal"
                    value={discounts[l.id] ?? ''}
                    onChange={(e) => setDiscounts((d) => ({ ...d, [l.id]: e.target.value }))}
                    placeholder="0"
                    aria-label={`${t('sale.discount')} ${l.name}`}
                    className="h-11 w-24 text-end"
                  />
                </label>
              </li>
            ))}
          </ul>
        )}

        <label className="flex flex-col gap-1 text-sm">
          {t('sale.customer')}
          <select
            value={customerId}
            onChange={(e) => setCustomerId(e.target.value)}
            className="min-h-11 rounded-md border bg-background px-3 text-sm"
          >
            <option value="">{t('sale.noCustomer')}</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>

        <div className="flex items-center justify-between border-t pt-3 font-semibold">
          <span>{t('sale.total')}</span>
          <span className="tabular-nums">{money(totals.totalCents)}</span>
        </div>

        <label className="flex flex-col gap-1 text-sm">
          {t('sale.tendered')}
          <Input
            inputMode="decimal"
            value={tendered}
            onChange={(e) => setTendered(e.target.value)}
            className="min-h-11"
          />
        </label>
        {previewChange !== null ? (
          <p className="text-sm">
            {t('sale.change')}: <span className="tabular-nums">{money(previewChange)}</span>
          </p>
        ) : null}

        <div className="grid grid-cols-3 gap-2">
          {(['cash', 'cib', 'edahabia'] as const).map((m) => (
            <Button
              key={m}
              type="button"
              className="min-h-11"
              disabled={pending || cartLines.length === 0 || invalidDiscount}
              onClick={() => pay(m)}
            >
              {t(`sale.payWith.${m}`)}
            </Button>
          ))}
        </div>

        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}

        {receipt ? (
          <div className="flex flex-col gap-2 rounded-md border p-3">
            <p className="text-sm font-medium">{t('sale.paid')}</p>
            <Button type="button" variant="outline" className="min-h-11" onClick={() => window.print()}>
              {t('sale.print')}
            </Button>
            {receipt.invoiceable && !receipt.invoiced ? (
              <Button type="button" variant="outline" className="min-h-11" disabled={pending} onClick={invoice}>
                {t('sale.invoice')}
              </Button>
            ) : null}
            {receipt.invoiced ? <p className="text-sm">{t('sale.invoiced')}</p> : null}
            <Button type="button" variant="ghost" className="min-h-11" onClick={() => setReceipt(null)}>
              {t('sale.newSale')}
            </Button>
            <div className="pos-ticket">
              <TicketLayout
                locale={locale}
                labels={ticketLabels((k) => tPrint(k))}
                company={company}
                number={receipt.number}
                date={new Date().toISOString().slice(0, 10)}
                lines={receipt.lines}
                vatLines={receipt.vatLines}
                totalCents={receipt.totalCents}
                paymentLabel={t(`sale.payWith.${receipt.method}`)}
                changeCents={receipt.changeCents}
              />
            </div>
          </div>
        ) : null}
      </aside>
    </div>
  );
}
