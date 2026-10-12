import { and, eq, sql } from 'drizzle-orm';
import { audit } from '@/core/audit';
import type { Ctx } from '@/core/ctx';
import { emit } from '@/core/events';
import { requirePerm } from '@/core/perms';
import { err, ok, type Result } from '@/core/result';
import { nextNumber } from '@/core/sequences';
import { posOrderLines, posOrders, posSessions } from '../schema';
import { formatMilli, isReturnQuantityAllowed, lineAmounts, orderTotals, parseMilli, parseQuantityMilli, returnableMilli } from './totals';

export interface RefundInput {
  orderId: string;
  lines: { lineId: string; quantity: string }[];
}

export interface RefundResult {
  refundOrderId: string;
  number: string;
  totalCents: bigint;
  method: string;
}

/**
 * Refund (retour) of part of a paid sale. Creates a refund ticket linked to the sale, in the open session.
 * Quantities are capped at sold minus already returned, per line. Prices come from the sale line, not the client.
 * Cash leaves the open drawer; card refunds use the original method and do not touch the drawer.
 */
export async function refundOrder(ctx: Ctx, input: RefundInput): Promise<Result<RefundResult>> {
  const perm = requirePerm(ctx, 'pos.order.refund');
  if (!perm.ok) return perm;
  if (input.lines.length === 0) return err('VALIDATION', 'NO_LINES', { field: 'lines' });

  const [original] = await ctx.tx
    .select()
    .from(posOrders)
    .where(and(eq(posOrders.id, input.orderId), eq(posOrders.companyId, ctx.companyId)))
    .for('update');
  if (!original) return err('NOT_FOUND', 'ORDER_NOT_FOUND');
  if (original.kind !== 'sale') return err('CONFLICT', 'NOT_A_SALE');

  const [session] = await ctx.tx
    .select({ id: posSessions.id })
    .from(posSessions)
    .where(and(eq(posSessions.companyId, ctx.companyId), eq(posSessions.state, 'open')))
    .limit(1)
    .for('update');
  if (!session) return err('STATE', 'SESSION_NOT_OPEN');

  const saleLines = await ctx.tx
    .select()
    .from(posOrderLines)
    .where(and(eq(posOrderLines.companyId, ctx.companyId), eq(posOrderLines.orderId, original.id)));
  const byId = new Map(saleLines.map((l) => [l.id, l]));

  // Merge repeated lines of the request and check each against what is still returnable.
  const requested = new Map<string, bigint>();
  for (const req of input.lines) {
    const line = byId.get(req.lineId);
    if (!line) return err('VALIDATION', 'LINE_NOT_FOUND', { field: 'lines' });
    const qty = parseQuantityMilli(req.quantity);
    if (qty === null) return err('VALIDATION', 'INVALID_QUANTITY', { field: 'lines' });
    requested.set(req.lineId, (requested.get(req.lineId) ?? BigInt(0)) + qty);
  }

  const priced: {
    line: (typeof saleLines)[number];
    quantityMilli: bigint;
    subtotalCents: bigint;
    taxCents: bigint;
  }[] = [];
  for (const [lineId, quantityMilli] of requested) {
    const line = byId.get(lineId);
    if (!line) return err('VALIDATION', 'LINE_NOT_FOUND', { field: 'lines' });
    const sold = parseMilli(line.quantity);
    const returned = parseMilli(line.returnedQuantity);
    if (sold === null || returned === null) return err('INTERNAL', 'BAD_LINE_QUANTITY');
    if (!isReturnQuantityAllowed(quantityMilli, returnableMilli(sold, returned))) {
      return err('CONFLICT', 'QUANTITY_EXCEEDS_RETURNABLE', { lineId });
    }
    const amounts = lineAmounts({
      unitPriceCents: line.unitPriceCents,
      quantityMilli,
      taxRate: line.taxRate,
      discountPercent: line.discountPercent,
    });
    if (amounts === null) return err('INTERNAL', 'BAD_LINE_DISCOUNT');
    priced.push({ line, quantityMilli, ...amounts });
  }

  const totals = orderTotals(priced);
  const number = await nextNumber(ctx, 'pos.refund', { prefix: 'POSR-{YYYY}-', padding: 5 });

  const [refund] = await ctx.tx
    .insert(posOrders)
    .values({
      companyId: ctx.companyId,
      sessionId: session.id,
      number,
      partnerId: original.partnerId,
      method: original.method,
      kind: 'refund',
      originalOrderId: original.id,
      untaxedCents: totals.untaxedCents,
      taxCents: totals.taxCents,
      totalCents: totals.totalCents,
      createdBy: ctx.userId,
    })
    .returning({ id: posOrders.id });
  if (!refund) return err('INTERNAL', 'INSERT_FAILED');

  await ctx.tx.insert(posOrderLines).values(
    priced.map((p) => ({
      companyId: ctx.companyId,
      orderId: refund.id,
      productId: p.line.productId,
      description: p.line.description,
      quantity: formatMilli(p.quantityMilli),
      unitPriceCents: p.line.unitPriceCents,
      taxRate: p.line.taxRate,
      discountPercent: p.line.discountPercent,
      taxId: p.line.taxId,
      subtotalCents: p.subtotalCents,
      taxCents: p.taxCents,
      sourceLineId: p.line.id,
      createdBy: ctx.userId,
    })),
  );

  // Track the returned quantity on each sale line. The sale line row is locked by the order lock above.
  for (const p of priced) {
    const returned = parseMilli(p.line.returnedQuantity) ?? BigInt(0);
    await ctx.tx
      .update(posOrderLines)
      .set({ returnedQuantity: formatMilli(returned + p.quantityMilli), updatedAt: sql`now()` })
      .where(eq(posOrderLines.id, p.line.id));
  }

  await audit(ctx, {
    action: 'create',
    entity: 'pos.order',
    recordId: refund.id,
    after: { number, kind: 'refund', originalOrderId: original.id, totalCents: totals.totalCents },
  });
  await emit(ctx, {
    name: 'pos.order.refunded',
    payload: {
      refundOrderId: refund.id,
      originalOrderId: original.id,
      number,
      sessionId: session.id,
      method: original.method,
      totalCents: totals.totalCents.toString(),
      untaxedCents: totals.untaxedCents.toString(),
      taxCents: totals.taxCents.toString(),
      lines: priced.map((p) => ({ productId: p.line.productId, quantity: formatMilli(p.quantityMilli) })),
    },
  });

  return ok({ refundOrderId: refund.id, number, totalCents: totals.totalCents, method: original.method });
}
