import { on } from '@/core/events';
import type { Ctx } from '@/core/ctx';
import type {
  CreditAmendmentRecorded,
  CreditContractActivated,
  CreditContractStateChanged,
  CreditPaymentRecorded,
  CreditPaymentReversed,
  CreditPenaltyCharged,
  InvoicePaymentRegistered,
  InvoicePosted,
  InventoryMovePosted,
  PosOrderPaid,
} from '@/core/events/catalog';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { invoiceLines as invoiceLineRows, invoices } from '@/modules/invoicing/schema';
import { products } from '@/modules/products/schema';
import { creditContracts, creditPayments } from '@/modules/credit_sales/schema';
import { stockMoves } from '@/modules/inventory/schema';
import { OPENING_STOCK_SOURCE } from '@/modules/inventory/service/adjustments';
import { journalEntries } from '@/modules/accounting/schema';
import { postEntry, reverseEntry } from './service/entries';
import { ensureDefaults } from './service/chart';
import { creditContractLines, creditPaymentLines, creditRefundLines, invoiceLines, markupAdjustmentLines, openingStockLines, paymentLines, posLines, stockMoveLines } from './service/posting';

// Side-effect module: imported from src/modules/accounting/index.ts so the handlers are registered.
// Handlers run in the emitter's transaction. A failed post throws so the emitter's transaction rolls back.
// Every entry is idempotent by (source entity, source id), enforced by postEntry.

function bigOrZero(value: string): bigint {
  return BigInt(value);
}

async function mustPost(ctx: Ctx, input: Parameters<typeof postEntry>[1]): Promise<void> {
  const result = await postEntry(ctx, input);
  if (!result.ok) throw new Error(`accounting: ${result.error.code} ${result.error.message}`);
}

on('invoicing.invoice.posted', async (ctx, event) => {
  const p = event.payload as InvoicePosted;
  const isSale = p.type === 'out_invoice' || p.type === 'out_refund';
  // Vendor bills: the stock-tracked goods part goes to 380 so it nets against the receipt (perpetual inventory).
  let stockedUntaxedCents = 0n;
  if (!isSale) {
    const [row] = await ctx.tx
      .select({ total: sql<string>`coalesce(sum(${invoiceLineRows.subtotalCents}), 0)` })
      .from(invoiceLineRows)
      .innerJoin(products, eq(products.id, invoiceLineRows.productId))
      .where(
        and(
          eq(invoiceLineRows.invoiceId, p.invoiceId),
          eq(invoiceLineRows.companyId, ctx.companyId),
          eq(products.kind, 'goods'),
          eq(products.trackStock, true),
        ),
      );
    stockedUntaxedCents = BigInt(row?.total ?? '0');
  }
  await mustPost(ctx, {
    journalCode: isSale ? 'VT' : 'AC',
    date: p.date,
    ref: p.number,
    sourceEntity: 'invoicing.invoice',
    sourceId: p.invoiceId,
    lines: invoiceLines({
      type: p.type,
      partnerId: p.partnerId,
      number: p.number,
      untaxedCents: bigOrZero(p.untaxedCents),
      taxCents: bigOrZero(p.taxCents),
      stampCents: bigOrZero(p.stampCents),
      totalCents: bigOrZero(p.totalCents),
      withholdingCents: bigOrZero(p.withholdingCents ?? '0'),
      withholdingAccountCode: p.withholdingAccountCode,
      stockedUntaxedCents,
    }),
  });
});

on('invoicing.payment.registered', async (ctx, event) => {
  const p = event.payload as InvoicePaymentRegistered;
  const [invoice] = await ctx.tx
    .select({ number: invoices.number })
    .from(invoices)
    .where(and(eq(invoices.id, p.invoiceId), eq(invoices.companyId, ctx.companyId)))
    .limit(1);
  const invoiceNumber = invoice?.number ?? p.invoiceId;
  await mustPost(ctx, {
    journalCode: p.method === 'cash' ? 'CA' : 'BQ',
    date: p.date,
    ref: invoiceNumber,
    sourceEntity: 'invoicing.payment',
    sourceId: p.paymentId,
    lines: paymentLines({
      type: p.type,
      partnerId: p.partnerId,
      amountCents: bigOrZero(p.amountCents),
      method: p.method,
      reference: invoiceNumber,
      stampCents: bigOrZero(p.stampCents ?? '0'),
    }),
  });
});

on('pos.order.paid', async (ctx, event) => {
  const p = event.payload as PosOrderPaid;
  await mustPost(ctx, {
    journalCode: p.method === 'cash' ? 'CA' : 'BQ',
    date: new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Algiers' }).format(new Date()),
    ref: p.number,
    sourceEntity: 'pos.order',
    sourceId: p.orderId,
    lines: posLines({
      orderId: p.orderId,
      number: p.number,
      method: p.method,
      totalCents: bigOrZero(p.totalCents),
      untaxedCents: bigOrZero(p.untaxedCents),
      taxCents: bigOrZero(p.taxCents),
    }),
  });
});

const ALGIERS_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Algiers', year: 'numeric', month: '2-digit', day: '2-digit' });

on('credit_sales.contract.activated', async (ctx, event) => {
  const p = event.payload as CreditContractActivated;
  await mustPost(ctx, {
    journalCode: 'VT',
    date: ALGIERS_DAY.format(new Date()),
    ref: p.number,
    sourceEntity: 'credit_sales.contract',
    sourceId: p.contractId,
    lines: creditContractLines({
      partnerId: p.partnerId,
      number: p.number,
      financedCents: bigOrZero(p.financedCents),
      downPaymentCents: bigOrZero(p.downPaymentCents),
      cashPriceCents: bigOrZero(p.cashPriceCents),
      markupCents: bigOrZero(p.markupCents),
    }),
  });
});

// Perpetual inventory: every valued move is booked at its CMUP value in the OD journal (no stock journal exists).
on('inventory.move.posted', async (ctx, event) => {
  const p = event.payload as InventoryMovePosted;
  const [move] = await ctx.tx
    .select({ sourceEntity: stockMoves.sourceEntity })
    .from(stockMoves)
    .where(and(eq(stockMoves.companyId, ctx.companyId), eq(stockMoves.id, p.moveId)));
  const valueCents = bigOrZero(p.valueCents);
  const lines = move?.sourceEntity === OPENING_STOCK_SOURCE
    ? openingStockLines({ valueCents, reference: p.reference })
    : stockMoveLines({ kind: p.kind, valueCents, reference: p.reference });
  if (lines.length === 0) return;
  await ensureDefaults(ctx);
  await mustPost(ctx, {
    journalCode: 'OD',
    date: p.date,
    ref: p.reference,
    sourceEntity: 'inventory.move',
    sourceId: p.moveId,
    lines,
  });
});

on('credit_sales.payment.recorded', async (ctx, event) => {
  const p = event.payload as CreditPaymentRecorded;
  const [payment] = await ctx.tx
    .select({ method: creditPayments.method, receivedAt: creditPayments.receivedAt, kind: creditPayments.kind })
    .from(creditPayments)
    .where(and(eq(creditPayments.id, p.paymentId), eq(creditPayments.companyId, ctx.companyId)))
    .limit(1);
  if (!payment) throw new Error(`accounting: credit payment ${p.paymentId} not found`);
  const [contract] = await ctx.tx
    .select({ reference: creditContracts.reference })
    .from(creditContracts)
    .where(and(eq(creditContracts.id, p.contractId), eq(creditContracts.companyId, ctx.companyId)))
    .limit(1);
  const reference = contract?.reference ?? p.contractId;
  await mustPost(ctx, {
    journalCode: payment.method === 'cash' ? 'CA' : 'BQ',
    date: ALGIERS_DAY.format(payment.receivedAt),
    ref: reference,
    sourceEntity: 'credit_sales.payment',
    sourceId: p.paymentId,
    lines: payment.kind === 'refund'
      ? creditRefundLines({ partnerId: p.partnerId, amountCents: bigOrZero(p.amountCents), method: payment.method, reference })
      : creditPaymentLines({
          partnerId: p.partnerId,
          amountCents: bigOrZero(p.amountCents),
          method: payment.method,
          reference,
        }),
  });
});

/** Reverses the posted journal entry of a source document, if one exists. Used for cancellations and corrections. */
async function reverseSourceEntry(ctx: Ctx, sourceEntity: string, sourceId: string): Promise<void> {
  const [entry] = await ctx.tx
    .select({ id: journalEntries.id })
    .from(journalEntries)
    .where(and(
      eq(journalEntries.companyId, ctx.companyId),
      eq(journalEntries.sourceEntity, sourceEntity),
      eq(journalEntries.sourceId, sourceId),
      eq(journalEntries.state, 'posted'),
      isNull(journalEntries.reversedById),
    ))
    .limit(1);
  if (!entry) return;
  const reversed = await reverseEntry(ctx, entry.id);
  if (!reversed.ok) throw new Error(`accounting: reverse ${sourceEntity} ${sourceId}: ${reversed.error.code}`);
}

// Payment correction: the payment's own entry is reversed, so the cash and the client balance go back.
on('credit_sales.payment.reversed', async (ctx, event) => {
  const p = event.payload as CreditPaymentReversed;
  await reverseSourceEntry(ctx, 'credit_sales.payment', p.paymentId);
});

// Cancelling an active contract reverses the activation entry (sales, markup and receivable). Payments stay.
on('credit_sales.contract.state_changed', async (ctx, event) => {
  const p = event.payload as CreditContractStateChanged;
  if (p.fromState === 'active' && p.toState === 'cancelled') {
    await reverseSourceEntry(ctx, 'credit_sales.contract', p.contractId);
  }
});

// Reschedule (extra markup, +) and early payoff (rebate, -). ⚠ needs accountant verification.
on('credit_sales.amendment.recorded', async (ctx, event) => {
  const p = event.payload as CreditAmendmentRecorded;
  const delta = bigOrZero(p.markupDeltaCents);
  if (delta === 0n) return;
  await mustPost(ctx, {
    journalCode: 'VT',
    date: ALGIERS_DAY.format(new Date()),
    ref: p.reference,
    sourceEntity: 'credit_sales.amendment',
    sourceId: p.amendmentId,
    lines: markupAdjustmentLines({ partnerId: p.partnerId, deltaCents: delta, reference: p.reference }),
  });
});

// Late penalty: Dr 411 / Cr 708, label to verify. Keyed by a per-charge id, so each month's charge posts once.
on('credit_sales.penalty.charged', async (ctx, event) => {
  const p = event.payload as CreditPenaltyCharged;
  await mustPost(ctx, {
    journalCode: 'VT',
    date: ALGIERS_DAY.format(new Date()),
    ref: `${p.reference} - pénalité à vérifier`,
    sourceEntity: 'credit_sales.penalty',
    sourceId: p.penaltyId,
    lines: markupAdjustmentLines({ partnerId: p.partnerId, deltaCents: bigOrZero(p.penaltyCents), reference: `${p.reference} - pénalité à vérifier` }),
  });
});
