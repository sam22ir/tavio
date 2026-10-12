'use server';

import { redirect } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { z } from 'zod';
import { defineAction } from '@/core/actions/define-action';
import type { Result } from '@/core/result';
import {
  closeSessionInput,
  invoiceOrderInput,
  lookupInput,
  movementInput,
  openSessionInput,
  payOrderInput,
  refundInput,
  returnableOrderInput,
  searchSalesInput,
} from './entities';
import { findProductByCode, getReturnableOrder, searchSales, type ReturnableOrder, type SaleSearchRow } from './service/queries';
import { invoiceOrder } from './service/invoice-order';
import { createPaidOrder } from './service/orders';
import { refundOrder, type RefundResult } from './service/refunds';
import { closeSession, openSession, recordSessionMovement, type SessionReport } from './service/sessions';
import type { ProductTile } from './service/queries';

const MODULE = 'pos';

const openSessionAction = defineAction(
  { perm: 'pos.session.write', schema: openSessionInput, module: MODULE },
  (ctx, input) => openSession(ctx, input),
);
const closeSessionAction = defineAction(
  { perm: 'pos.session.write', schema: closeSessionInput, module: MODULE },
  (ctx, input) => closeSession(ctx, input),
);
const payOrderAction = defineAction(
  { perm: 'pos.order.post', schema: payOrderInput, module: MODULE },
  (ctx, input) => createPaidOrder(ctx, input),
);
const refundAction = defineAction(
  { perm: 'pos.order.refund', schema: refundInput, module: MODULE },
  (ctx, input) => refundOrder(ctx, input),
);
const movementAction = defineAction(
  { perm: 'pos.session.write', schema: movementInput, module: MODULE },
  (ctx, input) => recordSessionMovement(ctx, input),
);
const invoiceAction = defineAction(
  { perm: 'pos.order.read', schema: invoiceOrderInput, module: MODULE },
  (ctx, input) => invoiceOrder(ctx, input),
);
const lookupAction = defineAction(
  { perm: 'pos.order.read', schema: lookupInput, module: MODULE },
  (ctx, input) => findProductByCode(ctx, input.code),
);
const searchSalesAction = defineAction(
  { perm: 'pos.order.read', schema: searchSalesInput, module: MODULE },
  (ctx, input) => searchSales(ctx, input.search),
);
const returnableAction = defineAction(
  { perm: 'pos.order.read', schema: returnableOrderInput, module: MODULE },
  (ctx, input) => getReturnableOrder(ctx, input.orderId),
);

/** Money crosses the action boundary as decimal strings in cents, never as bigint. */
export interface WireSessionReport {
  sessionId: string;
  state: 'open' | 'closed';
  openingCashCents: string;
  cashSalesCents: string;
  cashRefundsCents: string;
  cardSalesCents: string;
  cardRefundsCents: string;
  movementsInCents: string;
  movementsOutCents: string;
  orderCount: number;
  refundCount: number;
  expectedCashCents: string;
  closingCashCents: string | null;
  differenceCents: string | null;
  differenceReason: string | null;
}

export interface WirePaidOrder {
  orderId: string;
  number: string;
  totalCents: string;
  changeCents: string | null;
}

export interface WireRefund {
  refundOrderId: string;
  number: string;
  totalCents: string;
  method: string;
}

export interface WireProduct {
  id: string;
  name: string;
  priceCents: string;
  taxRate: string;
}

export interface WireSale {
  id: string;
  number: string;
  method: string;
  totalCents: string;
  paidAt: string;
  invoiced: boolean;
}

export interface WireReturnableOrder {
  id: string;
  number: string;
  method: string;
  totalCents: string;
  paidAt: string;
  lines: {
    lineId: string;
    productId: string;
    description: string;
    soldQuantity: string;
    returnableQuantity: string;
    unitPriceCents: string;
    taxRate: string;
    discountPercent: string;
  }[];
}

function toWireReport(r: SessionReport): WireSessionReport {
  return {
    sessionId: r.sessionId,
    state: r.state,
    openingCashCents: r.openingCashCents.toString(),
    cashSalesCents: r.cashSalesCents.toString(),
    cashRefundsCents: r.cashRefundsCents.toString(),
    cardSalesCents: r.cardSalesCents.toString(),
    cardRefundsCents: r.cardRefundsCents.toString(),
    movementsInCents: r.movementsInCents.toString(),
    movementsOutCents: r.movementsOutCents.toString(),
    orderCount: r.orderCount,
    refundCount: r.refundCount,
    expectedCashCents: r.expectedCashCents.toString(),
    closingCashCents: r.closingCashCents?.toString() ?? null,
    differenceCents: r.differenceCents?.toString() ?? null,
    differenceReason: r.differenceReason,
  };
}

export async function closeSessionAct(input: unknown): Promise<Result<WireSessionReport>> {
  const r = await closeSessionAction(input as z.input<typeof closeSessionInput>);
  return r.ok ? { ok: true, value: toWireReport(r.value) } : r;
}

export async function payOrderAct(input: unknown): Promise<Result<WirePaidOrder>> {
  const r = await payOrderAction(input as z.input<typeof payOrderInput>);
  if (!r.ok) return r;
  return {
    ok: true,
    value: {
      orderId: r.value.orderId,
      number: r.value.number,
      totalCents: r.value.totalCents.toString(),
      changeCents: r.value.changeCents?.toString() ?? null,
    },
  };
}

export async function refundOrderAct(input: unknown): Promise<Result<WireRefund>> {
  const r = await refundAction(input as z.input<typeof refundInput>);
  return r.ok ? { ok: true, value: toWireRefund(r.value) } : r;
}

function toWireRefund(r: RefundResult): WireRefund {
  return { refundOrderId: r.refundOrderId, number: r.number, totalCents: r.totalCents.toString(), method: r.method };
}

export async function recordMovementAct(input: unknown): Promise<Result<{ movementId: string }>> {
  return movementAction(input as z.input<typeof movementInput>);
}

export async function invoiceOrderAct(input: unknown): Promise<Result<{ invoiceId: string }>> {
  return invoiceAction(input as z.input<typeof invoiceOrderInput>);
}

export async function lookupProductAct(input: unknown): Promise<Result<WireProduct | null>> {
  const r = await lookupAction(input as z.input<typeof lookupInput>);
  if (!r.ok) return r;
  return { ok: true, value: r.value ? toWireProduct(r.value) : null };
}

function toWireProduct(p: ProductTile): WireProduct {
  return { id: p.id, name: p.name, priceCents: p.priceCents.toString(), taxRate: p.taxRate };
}

export async function searchSalesAct(input: unknown): Promise<Result<WireSale[]>> {
  const r = await searchSalesAction(input as z.input<typeof searchSalesInput>);
  if (!r.ok) return r;
  return {
    ok: true,
    value: r.value.map((s: SaleSearchRow) => ({
      id: s.id,
      number: s.number,
      method: s.method,
      totalCents: s.totalCents.toString(),
      paidAt: s.paidAt.toISOString(),
      invoiced: s.invoiced,
    })),
  };
}

export async function returnableOrderAct(input: unknown): Promise<Result<WireReturnableOrder>> {
  const r = await returnableAction(input as z.input<typeof returnableOrderInput>);
  if (!r.ok) return r;
  const o: ReturnableOrder = r.value;
  return {
    ok: true,
    value: {
      id: o.id,
      number: o.number,
      method: o.method,
      totalCents: o.totalCents.toString(),
      paidAt: o.paidAt.toISOString(),
      lines: o.lines.map((l) => ({ ...l, unitPriceCents: l.unitPriceCents.toString() })),
    },
  };
}

/** Form action for the open-session form on /pos. Redirects to the new session, or back with an error code. */
export async function openSessionForm(formData: FormData): Promise<void> {
  const locale = await getLocale();
  const result = await openSessionAction({ openingCash: String(formData.get('openingCash') ?? '') });
  if (result.ok) redirect(`/${locale}/pos/session/${result.value.sessionId}`);
  redirect(`/${locale}/pos?error=${encodeURIComponent(result.error.message)}`);
}
