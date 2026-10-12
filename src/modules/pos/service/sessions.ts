import { and, eq, sql } from 'drizzle-orm';
import { audit } from '@/core/audit';
import type { Ctx } from '@/core/ctx';
import { emit } from '@/core/events';
import { parseDzd } from '@/core/money';
import { requirePerm } from '@/core/perms';
import { err, ok, type Result } from '@/core/result';
import { posOrders, posSessionMovements, posSessions, type PosSession } from '../schema';
import { cashDifference, expectedCash } from './totals';

export interface SessionReport {
  sessionId: string;
  state: 'open' | 'closed';
  openingCashCents: bigint;
  cashSalesCents: bigint;
  cashRefundsCents: bigint;
  cardSalesCents: bigint;       // cib + edahabia, sales only
  cardRefundsCents: bigint;
  movementsInCents: bigint;     // cash in during the session
  movementsOutCents: bigint;    // cash out during the session
  orderCount: number;           // sales tickets
  refundCount: number;          // refund tickets
  expectedCashCents: bigint;
  closingCashCents: bigint | null;
  differenceCents: bigint | null;
  differenceReason: string | null;
}

function toCents(input: string): bigint | null {
  return parseDzd(input);
}

/** Opens a session for the current user. Only one open session per company at a time. */
export async function openSession(
  ctx: Ctx,
  input: { openingCash: string },
): Promise<Result<{ sessionId: string }>> {
  const perm = requirePerm(ctx, 'pos.session.write');
  if (!perm.ok) return perm;

  const opening = toCents(input.openingCash);
  if (opening === null) return err('VALIDATION', 'INVALID_AMOUNT');

  // Serialise openings for this company so two tills cannot both open the same drawer.
  await ctx.tx.execute(sql`select pg_advisory_xact_lock(hashtext(${ctx.companyId}), hashtext('pos.session.open'))`);
  const [openRow] = await ctx.tx
    .select({ id: posSessions.id })
    .from(posSessions)
    .where(and(eq(posSessions.companyId, ctx.companyId), eq(posSessions.state, 'open')))
    .limit(1);
  if (openRow) return err('STATE', 'SESSION_ALREADY_OPEN', { sessionId: openRow.id });

  const [row] = await ctx.tx
    .insert(posSessions)
    .values({ companyId: ctx.companyId, openedBy: ctx.userId, openingCashCents: opening, state: 'open', createdBy: ctx.userId })
    .returning({ id: posSessions.id });
  if (!row) return err('INTERNAL', 'INSERT_FAILED');

  await audit(ctx, { action: 'create', entity: 'pos.session', recordId: row.id, after: { openingCashCents: opening } });
  return ok({ sessionId: row.id });
}

/** Totals of a session, read from its sale and refund tickets and its cash movements. */
export async function sessionReport(ctx: Ctx, sessionId: string): Promise<Result<SessionReport>> {
  const perm = requirePerm(ctx, 'pos.session.read');
  if (!perm.ok) return perm;

  const [session] = await ctx.tx
    .select()
    .from(posSessions)
    .where(and(eq(posSessions.id, sessionId), eq(posSessions.companyId, ctx.companyId)));
  if (!session) return err('NOT_FOUND', 'SESSION_NOT_FOUND');
  return ok(await loadReport(ctx, session));
}

/** Builds the report without a permission check. Services that already checked their own permission use it. */
async function loadReport(ctx: Ctx, session: PosSession): Promise<SessionReport> {
  const sums = await ctx.tx
    .select({
      kind: posOrders.kind,
      method: posOrders.method,
      total: sql<bigint>`coalesce(sum(${posOrders.totalCents}), 0)::bigint`,
      count: sql<number>`count(*)::int`,
    })
    .from(posOrders)
    .where(and(eq(posOrders.companyId, ctx.companyId), eq(posOrders.sessionId, session.id)))
    .groupBy(posOrders.kind, posOrders.method);

  const movements = await ctx.tx
    .select({
      kind: posSessionMovements.kind,
      total: sql<bigint>`coalesce(sum(${posSessionMovements.amountCents}), 0)::bigint`,
    })
    .from(posSessionMovements)
    .where(and(eq(posSessionMovements.companyId, ctx.companyId), eq(posSessionMovements.sessionId, session.id)))
    .groupBy(posSessionMovements.kind);

  const totals = { cashSales: BigInt(0), cashRefunds: BigInt(0), cardSales: BigInt(0), cardRefunds: BigInt(0) };
  let orderCount = 0;
  let refundCount = 0;
  for (const s of sums) {
    const amount = BigInt(s.total);
    if (s.kind === 'refund') {
      refundCount += Number(s.count);
      if (s.method === 'cash') totals.cashRefunds += amount;
      else totals.cardRefunds += amount;
    } else {
      orderCount += Number(s.count);
      if (s.method === 'cash') totals.cashSales += amount;
      else totals.cardSales += amount;
    }
  }
  const movementIn = BigInt(movements.find((m) => m.kind === 'in')?.total ?? 0);
  const movementOut = BigInt(movements.find((m) => m.kind === 'out')?.total ?? 0);

  const expected = expectedCash(
    session.openingCashCents,
    totals.cashSales,
    totals.cashRefunds,
    movementIn - movementOut,
  );
  const closing = session.closingCashCents;
  return {
    sessionId: session.id,
    state: session.state === 'closed' ? 'closed' : 'open',
    openingCashCents: session.openingCashCents,
    cashSalesCents: totals.cashSales,
    cashRefundsCents: totals.cashRefunds,
    cardSalesCents: totals.cardSales,
    cardRefundsCents: totals.cardRefunds,
    movementsInCents: movementIn,
    movementsOutCents: movementOut,
    orderCount,
    refundCount,
    expectedCashCents: expected,
    closingCashCents: closing,
    differenceCents: closing === null ? null : closing - expected,
    differenceReason: session.differenceReason ?? null,
  };
}

/**
 * Closes an open session with the counted cash. When the count differs from the expected cash, a reason is
 * required. The difference is posted to 658/758 by the accounting handler of pos.session.closed.
 */
export async function closeSession(
  ctx: Ctx,
  input: { sessionId: string; closingCash: string; reason?: string },
): Promise<Result<SessionReport>> {
  const perm = requirePerm(ctx, 'pos.session.write');
  if (!perm.ok) return perm;

  const closing = toCents(input.closingCash);
  if (closing === null) return err('VALIDATION', 'INVALID_AMOUNT');

  const [session] = await ctx.tx
    .select()
    .from(posSessions)
    .where(and(eq(posSessions.id, input.sessionId), eq(posSessions.companyId, ctx.companyId)))
    .for('update');
  if (!session) return err('NOT_FOUND', 'SESSION_NOT_FOUND');
  if (session.state !== 'open') return err('STATE', 'SESSION_NOT_OPEN');

  const before = await loadReport(ctx, session);
  const difference = cashDifference(closing, before.expectedCashCents);
  const reason = input.reason?.trim() ?? '';
  if (difference !== BigInt(0) && reason === '') {
    return err('VALIDATION', 'REASON_REQUIRED', { field: 'reason', expectedCashCents: before.expectedCashCents.toString() });
  }
  const storedReason = difference === BigInt(0) ? null : reason;

  await ctx.tx
    .update(posSessions)
    .set({
      state: 'closed',
      closedAt: sql`now()`,
      closingCashCents: closing,
      differenceCents: difference,
      differenceReason: storedReason,
      updatedAt: sql`now()`,
    })
    .where(eq(posSessions.id, session.id));

  await audit(ctx, {
    action: 'close',
    entity: 'pos.session',
    recordId: session.id,
    after: { closingCashCents: closing, differenceCents: difference, reason: storedReason },
  });
  await emit(ctx, {
    name: 'pos.session.closed',
    payload: {
      sessionId: session.id,
      expectedCashCents: before.expectedCashCents.toString(),
      closingCashCents: closing.toString(),
      differenceCents: difference.toString(),
      reason: storedReason,
    },
  });

  return ok({
    ...before,
    state: 'closed',
    closingCashCents: closing,
    differenceCents: difference,
    differenceReason: storedReason,
  });
}

/** Cash in or cash out during an open session. The reason is required. Movements count in the expected cash. */
export async function recordSessionMovement(
  ctx: Ctx,
  input: { sessionId: string; kind: 'in' | 'out'; amount: string; reason: string },
): Promise<Result<{ movementId: string }>> {
  const perm = requirePerm(ctx, 'pos.session.write');
  if (!perm.ok) return perm;

  const amount = toCents(input.amount);
  if (amount === null || amount === BigInt(0)) return err('VALIDATION', 'INVALID_AMOUNT');
  const reason = input.reason.trim();
  if (reason === '') return err('VALIDATION', 'REASON_REQUIRED', { field: 'reason' });

  const [session] = await ctx.tx
    .select({ id: posSessions.id, state: posSessions.state })
    .from(posSessions)
    .where(and(eq(posSessions.id, input.sessionId), eq(posSessions.companyId, ctx.companyId)))
    .for('update');
  if (!session) return err('NOT_FOUND', 'SESSION_NOT_FOUND');
  if (session.state !== 'open') return err('STATE', 'SESSION_NOT_OPEN');

  const [row] = await ctx.tx
    .insert(posSessionMovements)
    .values({
      companyId: ctx.companyId,
      sessionId: session.id,
      kind: input.kind,
      amountCents: amount,
      reason,
      createdBy: ctx.userId,
    })
    .returning({ id: posSessionMovements.id });
  if (!row) return err('INTERNAL', 'INSERT_FAILED');

  await audit(ctx, {
    action: 'create',
    entity: 'pos.session_movement',
    recordId: row.id,
    after: { sessionId: session.id, kind: input.kind, amountCents: amount },
  });
  return ok({ movementId: row.id });
}
