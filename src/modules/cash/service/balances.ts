// Balances, eligibility and the read endpoints built on them. Nothing is stored: every figure is a sum over rows.
//
// Formulas (docs/cash-api-contract.md, "Balances"; pure arithmetic in rules.ts):
//   courierCustody[c]  = sum(collected_cents where state='collected' and courier=c)
//                        + sum(discrepancy_cents of c's remittances)
//   cashDesk           = sum(counted_cents of remittances) - sum(posted deposits) - sum(posted cash payouts)
//   bank               = sum(collected_cents where method='transfer' and state='received')
//                        + sum(posted deposits) - sum(posted bank payouts)
//   dealer.accrued     = sum(payable_cents of splits whose collection is not cancelled or failed)
//   dealer.eligible    = sum(payable_cents of splits whose collection is remitted or received) - sum(posted payouts)
//   dealer.paid        = sum(posted payouts)
//   dealer.balance     = accrued - paid
// Reversed deposits and payouts are excluded from every sum (state = 'posted' only).
import { and, asc, eq, gte, inArray, lte, sql, type SQL, type SQLWrapper } from 'drizzle-orm';
import type { Ctx } from '@/core/ctx';
import type { Tx } from '@/core/db/types';
import { dealers, memberships, roles } from '@/core/db/schema';
import { requirePerm } from '@/core/perms';
import { err, ok, type Result } from '@/core/result';
import { cashCollections, cashDeposits, cashPayouts, cashRemittances, cashSplits } from '../schema';
import {
  bankBalance,
  cashDeskBalance,
  courierCustody,
  dealerBalances,
  type DealerBalances,
} from './rules';
import type { z } from 'zod';
import { statementQuery } from './input';
import { userNames } from './shared';

/** SUM of a bigint-ish expression as a BigInt. Empty sum is 0. */
async function sumBig(q: Promise<Array<{ v: string | null }>>): Promise<bigint> {
  const rows = await q;
  return BigInt(rows[0]?.v ?? '0');
}

const sumText = (expr: SQLWrapper) => sql<string | null>`coalesce(sum(${expr}), 0)::text`;

/** Cash desk balance right now. Callers hold the cash-desk lock when they act on it. */
export async function cashDeskNow(tx: Tx, companyId: string): Promise<bigint> {
  const counted = await sumBig(
    tx.select({ v: sumText(cashRemittances.countedCents) }).from(cashRemittances).where(eq(cashRemittances.companyId, companyId)),
  );
  const deposits = await sumBig(
    tx
      .select({ v: sumText(cashDeposits.amountCents) })
      .from(cashDeposits)
      .where(and(eq(cashDeposits.companyId, companyId), eq(cashDeposits.state, 'posted'))),
  );
  const cashPaid = await sumBig(
    tx
      .select({ v: sumText(cashPayouts.amountCents) })
      .from(cashPayouts)
      .where(and(eq(cashPayouts.companyId, companyId), eq(cashPayouts.state, 'posted'), eq(cashPayouts.method, 'cash'))),
  );
  return cashDeskBalance(counted, deposits, cashPaid);
}

/** Eligible balance of one dealer right now: settled payable minus posted payouts. */
export async function dealerEligibleNow(tx: Tx, companyId: string, dealerId: string): Promise<bigint> {
  const totals = await dealerTotals(tx, companyId, dealerId);
  return totals.get(dealerId)?.eligibleCents ?? 0n;
}

/** Courier custody for every courier that has a row, keyed by courier user id. */
async function custodyByCourier(tx: Tx, companyId: string): Promise<Map<string, bigint>> {
  const collected = await tx
    .select({ courier: cashCollections.courierUserId, v: sumText(cashCollections.collectedCents) })
    .from(cashCollections)
    .where(and(eq(cashCollections.companyId, companyId), eq(cashCollections.state, 'collected')))
    .groupBy(cashCollections.courierUserId);
  const discrepancy = await tx
    .select({ courier: cashRemittances.courierUserId, v: sumText(cashRemittances.discrepancyCents) })
    .from(cashRemittances)
    .where(eq(cashRemittances.companyId, companyId))
    .groupBy(cashRemittances.courierUserId);

  const out = new Map<string, bigint>();
  for (const row of collected) {
    if (row.courier) out.set(row.courier, courierCustody(BigInt(row.v ?? '0'), 0n));
  }
  for (const row of discrepancy) {
    if (!row.courier) continue;
    const prior = out.get(row.courier) ?? 0n;
    out.set(row.courier, courierCustody(prior, BigInt(row.v ?? '0')));
  }
  return out;
}

/**
 * Per-dealer totals for every dealer with money, or only `dealerId` when given. Three grouped queries, all tenant-scoped.
 */
export async function dealerTotals(tx: Tx, companyId: string, dealerId?: string): Promise<Map<string, DealerBalances>> {
  const dealerCond = dealerId ? eq(cashSplits.dealerId, dealerId) : undefined;
  const accrued = await tx
    .select({ dealer: cashSplits.dealerId, v: sumText(cashSplits.payableCents) })
    .from(cashSplits)
    .innerJoin(cashCollections, and(eq(cashCollections.id, cashSplits.collectionId), eq(cashCollections.companyId, cashSplits.companyId)))
    .where(
      and(
        eq(cashSplits.companyId, companyId),
        sql`${cashCollections.state} not in ('cancelled', 'failed')`,
        dealerCond,
      ),
    )
    .groupBy(cashSplits.dealerId);
  const settled = await tx
    .select({ dealer: cashSplits.dealerId, v: sumText(cashSplits.payableCents) })
    .from(cashSplits)
    .innerJoin(cashCollections, and(eq(cashCollections.id, cashSplits.collectionId), eq(cashCollections.companyId, cashSplits.companyId)))
    .where(
      and(
        eq(cashSplits.companyId, companyId),
        inArray(cashCollections.state, ['remitted', 'received']),
        dealerCond,
      ),
    )
    .groupBy(cashSplits.dealerId);
  const paid = await tx
    .select({ dealer: cashPayouts.dealerId, v: sumText(cashPayouts.amountCents) })
    .from(cashPayouts)
    .where(
      and(
        eq(cashPayouts.companyId, companyId),
        eq(cashPayouts.state, 'posted'),
        dealerId ? eq(cashPayouts.dealerId, dealerId) : undefined,
      ),
    )
    .groupBy(cashPayouts.dealerId);

  const acc = new Map(accrued.map((r) => [r.dealer, BigInt(r.v ?? '0')] as const));
  const set = new Map(settled.map((r) => [r.dealer, BigInt(r.v ?? '0')] as const));
  const pd = new Map(paid.map((r) => [r.dealer, BigInt(r.v ?? '0')] as const));
  const ids = new Set<string>([...acc.keys(), ...set.keys(), ...pd.keys()]);
  if (dealerId) ids.add(dealerId);

  const out = new Map<string, DealerBalances>();
  for (const id of ids) {
    out.set(
      id,
      dealerBalances({ accrued: acc.get(id) ?? 0n, payableOnSettled: set.get(id) ?? 0n, paid: pd.get(id) ?? 0n }),
    );
  }
  return out;
}

// --- Read endpoints -----------------------------------------------------------------------------------------

export async function dealersRest(ctx: Ctx): Promise<Result<unknown[]>> {
  const perm = requirePerm(ctx, 'cash.collection.read');
  if (!perm.ok) return perm;
  const rows = await ctx.tx
    .select({ id: dealers.id, name: dealers.name, code: dealers.code, commissionBps: dealers.commissionBps, active: dealers.active })
    .from(dealers)
    .where(eq(dealers.companyId, ctx.companyId))
    .orderBy(asc(dealers.name), asc(dealers.id));
  return ok(rows);
}

/** Active couriers sorted by name. Ids come from the tenant tx, names from the owner connection (see userNames). */
async function activeCouriers(tx: Tx, companyId: string): Promise<Array<{ id: string; name: string }>> {
  const ids = await tx
    .select({ id: memberships.userId })
    .from(memberships)
    .innerJoin(roles, eq(roles.id, memberships.roleId))
    .where(and(eq(memberships.companyId, companyId), eq(memberships.status, 'active'), eq(roles.key, 'courier')));
  const names = await userNames(companyId, ids.map((r) => r.id));
  return ids
    .map((r) => ({ id: r.id, name: names.get(r.id) ?? '' }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

/** Active couriers. The CRM has no phone on users, so phone is null in v1 (open point). */
export async function couriersRest(ctx: Ctx): Promise<Result<Array<{ id: string; name: string; phone: null }>>> {
  const perm = requirePerm(ctx, 'cash.collection.read');
  if (!perm.ok) return perm;
  const rows = await activeCouriers(ctx.tx, ctx.companyId);
  return ok(rows.map((r) => ({ id: r.id, name: r.name, phone: null })));
}

export async function balancesRest(ctx: Ctx): Promise<Result<unknown>> {
  const perm = requirePerm(ctx, 'cash.statement.read');
  if (!perm.ok) return perm;
  const companyId = ctx.companyId;

  const cashDeskCents = await cashDeskNow(ctx.tx, companyId);
  const receivedTransfers = await sumBig(
    ctx.tx
      .select({ v: sumText(cashCollections.collectedCents) })
      .from(cashCollections)
      .where(and(eq(cashCollections.companyId, companyId), eq(cashCollections.method, 'transfer'), eq(cashCollections.state, 'received'))),
  );
  const deposits = await sumBig(
    ctx.tx
      .select({ v: sumText(cashDeposits.amountCents) })
      .from(cashDeposits)
      .where(and(eq(cashDeposits.companyId, companyId), eq(cashDeposits.state, 'posted'))),
  );
  const bankPaid = await sumBig(
    ctx.tx
      .select({ v: sumText(cashPayouts.amountCents) })
      .from(cashPayouts)
      .where(and(eq(cashPayouts.companyId, companyId), eq(cashPayouts.state, 'posted'), eq(cashPayouts.method, 'bank'))),
  );
  const bankCents = bankBalance(receivedTransfers, deposits, bankPaid);

  const custody = await custodyByCourier(ctx.tx, companyId);
  const couriers = await activeCouriers(ctx.tx, companyId);

  const dealerRows = await ctx.tx
    .select({ id: dealers.id, name: dealers.name })
    .from(dealers)
    .where(eq(dealers.companyId, companyId))
    .orderBy(asc(dealers.name), asc(dealers.id));
  const totals = await dealerTotals(ctx.tx, companyId);

  return ok({
    cashDeskCents: cashDeskCents.toString(),
    bankCents: bankCents.toString(),
    couriers: couriers.map((c) => ({ courierId: c.id, name: c.name, custodyCents: (custody.get(c.id) ?? 0n).toString() })),
    dealers: dealerRows.map((d) => {
      const t = totals.get(d.id) ?? dealerBalances({ accrued: 0n, payableOnSettled: 0n, paid: 0n });
      return {
        dealerId: d.id,
        name: d.name,
        accruedCents: t.accruedCents.toString(),
        eligibleCents: t.eligibleCents.toString(),
        paidCents: t.paidCents.toString(),
        balanceCents: t.balanceCents.toString(),
      };
    }),
  });
}

/**
 * Dealer statement. Totals are all-time balances. The from/to dates filter only the rows and the payouts listed.
 * Rows are collections that carry a split (money that reached the dealer's ledger), so they tie to the totals.
 * Rows never carry customer name, phone or address.
 */
export async function dealerStatementRest(
  ctx: Ctx,
  dealerId: string,
  query: z.infer<typeof statementQuery>,
): Promise<Result<unknown>> {
  const perm = requirePerm(ctx, 'cash.statement.read');
  if (!perm.ok) return perm;
  const [dealer] = await ctx.tx
    .select({ id: dealers.id, name: dealers.name, code: dealers.code, commissionBps: dealers.commissionBps, active: dealers.active })
    .from(dealers)
    .where(and(eq(dealers.companyId, ctx.companyId), eq(dealers.id, dealerId)))
    .limit(1);
  if (!dealer) return err('NOT_FOUND', 'Dealer not found');

  const totals = (await dealerTotals(ctx.tx, ctx.companyId, dealerId)).get(dealerId) ??
    dealerBalances({ accrued: 0n, payableOnSettled: 0n, paid: 0n });

  // Event date of a collection: the collection or receipt moment, else the creation moment (UTC calendar date).
  const eventDate = sql`(coalesce(${cashCollections.collectedAt}, ${cashCollections.receivedAt}, ${cashCollections.createdAt}) at time zone 'UTC')::date`;
  const dateConds: SQL[] = [];
  if (query.from) dateConds.push(gte(eventDate, sql`${query.from}::date`));
  if (query.to) dateConds.push(lte(eventDate, sql`${query.to}::date`));

  const rows = await ctx.tx
    .select({
      date: sql<string>`to_char(${eventDate}, 'YYYY-MM-DD')`,
      reference: cashCollections.reference,
      orderRef: cashCollections.orderRef,
      state: cashCollections.state,
      collectedCents: cashCollections.collectedCents,
      expectedCents: cashCollections.expectedCents,
      commissionCents: cashSplits.commissionCents,
      payableCents: cashSplits.payableCents,
    })
    .from(cashSplits)
    .innerJoin(cashCollections, and(eq(cashCollections.id, cashSplits.collectionId), eq(cashCollections.companyId, cashSplits.companyId)))
    .where(and(eq(cashSplits.companyId, ctx.companyId), eq(cashSplits.dealerId, dealerId), ...dateConds))
    .orderBy(asc(eventDate), asc(cashCollections.reference));

  const payouts = await ctx.tx
    .select()
    .from(cashPayouts)
    .where(
      and(
        eq(cashPayouts.companyId, ctx.companyId),
        eq(cashPayouts.dealerId, dealerId),
        ...(query.from ? [gte(sql`(${cashPayouts.paidAt} at time zone 'UTC')::date`, sql`${query.from}::date`)] : []),
        ...(query.to ? [lte(sql`(${cashPayouts.paidAt} at time zone 'UTC')::date`, sql`${query.to}::date`)] : []),
      ),
    )
    .orderBy(asc(cashPayouts.paidAt), asc(cashPayouts.id));

  return ok({
    dealer: { id: dealer.id, name: dealer.name, code: dealer.code, commissionBps: dealer.commissionBps, active: dealer.active },
    totals: {
      accruedCents: totals.accruedCents.toString(),
      eligibleCents: totals.eligibleCents.toString(),
      paidCents: totals.paidCents.toString(),
      balanceCents: totals.balanceCents.toString(),
    },
    rows: rows.map((r) => ({
      date: r.date,
      reference: r.reference,
      orderRef: r.orderRef,
      state: r.state,
      amountCents: (r.collectedCents ?? r.expectedCents).toString(),
      commissionCents: r.commissionCents.toString(),
      payableCents: r.payableCents.toString(),
    })),
    payouts: payouts.map(payoutJson),
  });
}

export function payoutJson(p: typeof cashPayouts.$inferSelect) {
  return {
    id: p.id,
    dealerId: p.dealerId,
    amountCents: p.amountCents.toString(),
    method: p.method,
    reference: p.reference,
    paidAt: p.paidAt.toISOString(),
    paidBy: p.paidBy,
    state: p.state,
    reversedAt: p.reversedAt ? p.reversedAt.toISOString() : null,
    reversedBy: p.reversedBy,
    reverseReason: p.reverseReason,
  };
}
