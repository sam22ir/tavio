import { and, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import type { Ctx } from '@/core/ctx';
import { requirePerm } from '@/core/perms';
import { err, ok, type Result } from '@/core/result';
import { partners } from '@/modules/contacts/schema';
import { taxes } from '@/modules/l10n_dz/schema';
import { products } from '@/modules/products/schema';
import { posOrderLines, posOrders, posSessions, type PosSession } from '../schema';
import { formatMilli, parseMilli, returnableMilli } from './totals';

export interface SessionListRow {
  id: string;
  state: 'open' | 'closed';
  openedAt: Date;
  closedAt: Date | null;
  openingCashCents: bigint;
}

export async function listSessions(ctx: Ctx): Promise<Result<SessionListRow[]>> {
  const perm = requirePerm(ctx, 'pos.session.read');
  if (!perm.ok) return perm;
  const rows = await ctx.tx
    .select({
      id: posSessions.id,
      state: posSessions.state,
      openedAt: posSessions.openedAt,
      closedAt: posSessions.closedAt,
      openingCashCents: posSessions.openingCashCents,
    })
    .from(posSessions)
    .where(eq(posSessions.companyId, ctx.companyId))
    .orderBy(desc(posSessions.openedAt))
    .limit(100);
  return ok(rows.map((r) => ({ ...r, state: r.state === 'closed' ? 'closed' : 'open' })));
}

export async function getSession(ctx: Ctx, sessionId: string): Promise<Result<PosSession>> {
  const perm = requirePerm(ctx, 'pos.session.read');
  if (!perm.ok) return perm;
  const [row] = await ctx.tx
    .select()
    .from(posSessions)
    .where(and(eq(posSessions.id, sessionId), eq(posSessions.companyId, ctx.companyId)));
  return row ? ok(row) : err('NOT_FOUND', 'SESSION_NOT_FOUND');
}

export interface ProductTile {
  id: string;
  name: string;
  priceCents: bigint;
  taxRate: string;            // percent of the default sale tax, "0" when none
}

/** Active products for the sale grid. The search is a case-insensitive prefix-free substring match. */
export async function sellableProducts(ctx: Ctx, search?: string): Promise<Result<ProductTile[]>> {
  const perm = requirePerm(ctx, 'pos.order.read');
  if (!perm.ok) return perm;
  const term = search?.trim().replace(/[%_\\]/g, '');
  const rows = await ctx.tx
    .select({ id: products.id, name: products.name, priceCents: products.salePriceCents, taxId: products.defaultTaxId })
    .from(products)
    .where(
      and(
        eq(products.companyId, ctx.companyId),
        eq(products.active, true),
        term ? ilike(products.name, `%${term}%`) : undefined,
      ),
    )
    .orderBy(products.name)
    .limit(200);
  const taxIds = rows.map((r) => r.taxId).filter((id): id is string => id !== null);
  const taxRows = taxIds.length
    ? await ctx.tx
        .select({ id: taxes.id, rate: taxes.rate })
        .from(taxes)
        .where(and(eq(taxes.companyId, ctx.companyId), inArray(taxes.id, taxIds)))
    : [];
  const rateById = new Map(taxRows.map((t) => [t.id, t.rate]));
  return ok(
    rows.map((r) => ({
      id: r.id,
      name: r.name,
      priceCents: r.priceCents,
      taxRate: (r.taxId && rateById.get(r.taxId)) || '0',
    })),
  );
}

/** The sellable product with this barcode or SKU, exact match. Null when there is none. */
export async function findProductByCode(ctx: Ctx, code: string): Promise<Result<ProductTile | null>> {
  const perm = requirePerm(ctx, 'pos.order.read');
  if (!perm.ok) return perm;
  const value = code.trim();
  if (value === '') return ok(null);
  const [row] = await ctx.tx
    .select({ id: products.id, name: products.name, priceCents: products.salePriceCents, taxId: products.defaultTaxId })
    .from(products)
    .where(
      and(
        eq(products.companyId, ctx.companyId),
        eq(products.active, true),
        or(eq(products.barcode, value), eq(products.sku, value)),
      ),
    )
    .limit(1);
  if (!row) return ok(null);
  const [tax] = row.taxId
    ? await ctx.tx
        .select({ rate: taxes.rate })
        .from(taxes)
        .where(and(eq(taxes.companyId, ctx.companyId), eq(taxes.id, row.taxId)))
        .limit(1)
    : [];
  return ok({ id: row.id, name: row.name, priceCents: row.priceCents, taxRate: tax?.rate ?? '0' });
}

export interface SaleSearchRow {
  id: string;
  number: string;
  method: string;
  totalCents: bigint;
  paidAt: Date;
  invoiced: boolean;
}

/** Sales for the returns list: today's tickets, or tickets whose number matches the search text. */
export async function searchSales(ctx: Ctx, search?: string): Promise<Result<SaleSearchRow[]>> {
  const perm = requirePerm(ctx, 'pos.order.read');
  if (!perm.ok) return perm;
  const term = search?.trim().replace(/[%_\\]/g, '') ?? '';
  const rows = await ctx.tx
    .select({
      id: posOrders.id,
      number: posOrders.number,
      method: posOrders.method,
      totalCents: posOrders.totalCents,
      paidAt: posOrders.paidAt,
      invoiceId: posOrders.invoiceId,
    })
    .from(posOrders)
    .where(
      and(
        eq(posOrders.companyId, ctx.companyId),
        eq(posOrders.kind, 'sale'),
        term
          ? ilike(posOrders.number, `%${term}%`)
          : sql`${posOrders.paidAt} >= date_trunc('day', now() at time zone 'Africa/Algiers') at time zone 'Africa/Algiers'`,
      ),
    )
    .orderBy(desc(posOrders.paidAt))
    .limit(50);
  return ok(rows.map((r) => ({ id: r.id, number: r.number, method: r.method, totalCents: r.totalCents, paidAt: r.paidAt, invoiced: r.invoiceId !== null })));
}

export interface ReturnableLine {
  lineId: string;
  productId: string;
  description: string;
  soldQuantity: string;       // thousandths, as a decimal string
  returnableQuantity: string;
  unitPriceCents: bigint;
  taxRate: string;
  discountPercent: string;
}

export interface ReturnableOrder {
  id: string;
  number: string;
  method: string;
  totalCents: bigint;
  paidAt: Date;
  lines: ReturnableLine[];
}

/** A sale with each line's sold and still-returnable quantity. Used by the returns dialog. */
export async function getReturnableOrder(ctx: Ctx, orderId: string): Promise<Result<ReturnableOrder>> {
  const perm = requirePerm(ctx, 'pos.order.read');
  if (!perm.ok) return perm;
  const [order] = await ctx.tx
    .select()
    .from(posOrders)
    .where(and(eq(posOrders.id, orderId), eq(posOrders.companyId, ctx.companyId)));
  if (!order || order.kind !== 'sale') return err('NOT_FOUND', 'ORDER_NOT_FOUND');
  const lines = await ctx.tx
    .select()
    .from(posOrderLines)
    .where(and(eq(posOrderLines.companyId, ctx.companyId), eq(posOrderLines.orderId, order.id)));
  return ok({
    id: order.id,
    number: order.number,
    method: order.method,
    totalCents: order.totalCents,
    paidAt: order.paidAt,
    lines: lines.map((l) => {
      const sold = parseMilli(l.quantity) ?? BigInt(0);
      const returned = parseMilli(l.returnedQuantity) ?? BigInt(0);
      return {
        lineId: l.id,
        productId: l.productId,
        description: l.description,
        soldQuantity: formatMilli(sold),
        returnableQuantity: formatMilli(returnableMilli(sold, returned)),
        unitPriceCents: l.unitPriceCents,
        taxRate: l.taxRate,
        discountPercent: l.discountPercent,
      };
    }),
  });
}

export interface CustomerOption {
  id: string;
  name: string;
}

/** Active customers for the sale's optional customer picker. */
export async function listCustomers(ctx: Ctx): Promise<Result<CustomerOption[]>> {
  const perm = requirePerm(ctx, 'pos.order.read');
  if (!perm.ok) return perm;
  const rows = await ctx.tx
    .select({ id: partners.id, name: partners.displayName })
    .from(partners)
    .where(and(eq(partners.companyId, ctx.companyId), eq(partners.isCustomer, true), eq(partners.active, true)))
    .orderBy(partners.displayName)
    .limit(300);
  return ok(rows);
}

