import { and, eq } from 'drizzle-orm';
import { audit } from '@/core/audit';
import type { Ctx } from '@/core/ctx';
import { requirePerm } from '@/core/perms';
import { err, ok, type Result } from '@/core/result';
import { createInvoice, type NewInvoiceLine } from '@/modules/invoicing/service/create';
import { posOrderLines, posOrders } from '../schema';
import { formatMilli, isPositive, parseMilli } from './totals';

/**
 * Creates a customer invoice (draft) from a paid POS sale, for a B2B customer. Lines are the sale lines
 * net of what was already returned. Reuses the invoicing service, so the invoice numbering and totals match.
 */
export async function invoiceOrder(ctx: Ctx, input: { orderId: string }): Promise<Result<{ invoiceId: string }>> {
  const perm = requirePerm(ctx, 'pos.order.read');
  if (!perm.ok) return perm;

  const [order] = await ctx.tx
    .select()
    .from(posOrders)
    .where(and(eq(posOrders.id, input.orderId), eq(posOrders.companyId, ctx.companyId)))
    .for('update');
  if (!order) return err('NOT_FOUND', 'ORDER_NOT_FOUND');
  if (order.kind !== 'sale') return err('CONFLICT', 'NOT_A_SALE');
  if (order.invoiceId) return err('CONFLICT', 'ALREADY_INVOICED', { invoiceId: order.invoiceId });
  if (!order.partnerId) return err('VALIDATION', 'PARTNER_REQUIRED', { field: 'partnerId' });

  const lines = await ctx.tx
    .select()
    .from(posOrderLines)
    .where(and(eq(posOrderLines.companyId, ctx.companyId), eq(posOrderLines.orderId, order.id)));

  const invoiceLines: NewInvoiceLine[] = [];
  for (const line of lines) {
    const sold = parseMilli(line.quantity);
    const returned = parseMilli(line.returnedQuantity);
    if (sold === null || returned === null) return err('INTERNAL', 'BAD_LINE_QUANTITY');
    const netMilli = sold - returned;
    if (!isPositive(netMilli)) continue;
    invoiceLines.push({
      productId: line.productId,
      description: line.description,
      quantity: formatMilli(netMilli),
      unitPriceCents: line.unitPriceCents,
      discountRate: line.discountPercent,
      taxId: line.taxId,
    });
  }
  if (invoiceLines.length === 0) return err('CONFLICT', 'NOTHING_TO_INVOICE');

  const created = await createInvoice(ctx, {
    type: 'out_invoice',
    partnerId: order.partnerId,
    origin: order.number,
    sourceEntity: 'pos.order',
    sourceId: order.id,
    lines: invoiceLines,
  });
  if (!created.ok) return created;

  await ctx.tx.update(posOrders).set({ invoiceId: created.value.id }).where(eq(posOrders.id, order.id));
  await audit(ctx, {
    action: 'create',
    entity: 'pos.order.invoice',
    recordId: order.id,
    after: { invoiceId: created.value.id },
  });
  return ok({ invoiceId: created.value.id });
}

