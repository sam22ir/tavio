// Cash desk: remittances (courier hand-over), deposits (cash desk to bank) and dealer payouts. Reversals are state changes.
//
// Locking (always in this order when both are taken): dealer row (FOR UPDATE), then the company cash desk
// (pg_advisory_xact_lock). Balances are computed after the lock, so a concurrent transaction's committed work is seen.
import { and, asc, desc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import type { z } from 'zod';
import type { Ctx } from '@/core/ctx';
import type { Tx } from '@/core/db/types';
import { audit } from '@/core/audit';
import { requirePerm } from '@/core/perms';
import { err, ok, type Result } from '@/core/result';
import { dealers } from '@/core/db/schema';
import { cashCollections, cashDeposits, cashPayouts, cashRemittances } from '../schema';
import { cashDeskNow, dealerEligibleNow, payoutJson } from './balances';
import { depositBody, payoutBody, remittanceBody, reverseBody, cashPageQuery, payoutsQuery, remittancesQuery } from './input';
import { discrepancy, parseCents, remittanceViolation, settlementViolation, MSG } from './rules';
import { lockScope, requireCourier, requireMember } from './shared';

const DESK_SCOPE = 'cash-desk';

// --- Remittances ----------------------------------------------------------------------------------------------

export interface RemittanceJson {
  id: string;
  courierId: string;
  declaredCents: string;
  countedCents: string;
  discrepancyCents: string;
  discrepancyNote: string | null;
  confirmedBy: string;
  confirmedAt: string;
  collectionIds: string[];
}

/** Remittance shapes with their collection ids, read in one query for all rows given. */
async function remittanceJsons(tx: Tx, companyId: string, rows: Array<typeof cashRemittances.$inferSelect>): Promise<RemittanceJson[]> {
  if (rows.length === 0) return [];
  const members = await tx
    .select({ id: cashCollections.id, remittanceId: cashCollections.remittanceId })
    .from(cashCollections)
    .where(and(eq(cashCollections.companyId, companyId), inArray(cashCollections.remittanceId, rows.map((r) => r.id))))
    .orderBy(asc(cashCollections.reference));
  const byRemittance = new Map<string, string[]>();
  for (const m of members) {
    if (!m.remittanceId) continue;
    const list = byRemittance.get(m.remittanceId) ?? [];
    list.push(m.id);
    byRemittance.set(m.remittanceId, list);
  }
  return rows.map((r) => remittanceToJson(r, byRemittance.get(r.id) ?? []));
}

/** Pure: remittance row and its collection ids to the response shape (the contract's seven keys, plus the note and confirmer). */
export function remittanceToJson(r: typeof cashRemittances.$inferSelect, collectionIds: string[]): RemittanceJson {
  return {
    id: r.id,
    courierId: r.courierUserId,
    declaredCents: r.declaredCents.toString(),
    countedCents: r.countedCents.toString(),
    discrepancyCents: r.discrepancyCents.toString(),
    discrepancyNote: r.discrepancyNote,
    confirmedBy: r.confirmedBy,
    confirmedAt: r.confirmedAt.toISOString(),
    collectionIds,
  };
}

export async function createRemittance(ctx: Ctx, body: z.infer<typeof remittanceBody>): Promise<Result<RemittanceJson>> {
  const perm = requirePerm(ctx, 'cash.remittance.confirm');
  if (!perm.ok) return perm;

  if (body.idempotencyKey) {
    await lockScope(ctx.tx, ctx.companyId, `remittance-key:${body.idempotencyKey}`);
    const [existing] = await ctx.tx
      .select()
      .from(cashRemittances)
      .where(and(eq(cashRemittances.companyId, ctx.companyId), eq(cashRemittances.idempotencyKey, body.idempotencyKey)))
      .limit(1);
    if (existing) return ok((await remittanceJsons(ctx.tx, ctx.companyId, [existing]))[0]!);
  }

  if (new Set(body.collectionIds).size !== body.collectionIds.length) {
    return err('VALIDATION', 'collectionIds must not repeat');
  }
  const courier = await requireCourier(ctx.tx, ctx.companyId, body.courierId);
  if (!courier.ok) return courier;
  const confirmer = await requireMember(ctx.tx, ctx.companyId, body.confirmedBy, 'confirmedBy');
  if (!confirmer.ok) return confirmer;
  const counted = parseCents(body.countedCents);
  if (counted === null) return err('VALIDATION', 'countedCents must be a decimal string of integer cents');

  // Lock the listed collections in id order so two remittances cannot take the same row.
  const ids = [...body.collectionIds].sort();
  const rows = ids.length
    ? await ctx.tx
        .select()
        .from(cashCollections)
        .where(and(eq(cashCollections.companyId, ctx.companyId), inArray(cashCollections.id, ids)))
        .orderBy(asc(cashCollections.id))
        .for('update')
    : [];
  if (rows.length !== ids.length) return err('VALIDATION', 'Every collection in collectionIds must exist');
  for (const row of rows) {
    if (row.state !== 'collected') return err('STATE', `Cannot remit a collection in state ${row.state}`);
    if (row.courierUserId !== body.courierId) return err('FORBIDDEN', 'Collection belongs to another courier');
  }

  // declared is the sum of the rows just read, never the request.
  const declared = rows.reduce((sum, r) => sum + (r.collectedCents ?? 0n), 0n);
  const violation = remittanceViolation({
    courierId: body.courierId,
    confirmedBy: body.confirmedBy,
    countedCents: counted,
    declaredCents: declared,
    collectionCount: ids.length,
    discrepancyNote: body.discrepancyNote ?? null,
  });
  if (!violation.ok) return err(violation.code, violation.message);

  // A settlement pays back a shortage and may not exceed it. The courier lock serialises concurrent settlements.
  if (ids.length === 0) {
    await lockScope(ctx.tx, ctx.companyId, `courier-settlement:${body.courierId}`);
    const [owedRow] = await ctx.tx
      .select({ v: sql<string>`coalesce(sum(${cashRemittances.discrepancyCents}), 0)::text` })
      .from(cashRemittances)
      .where(and(eq(cashRemittances.companyId, ctx.companyId), eq(cashRemittances.courierUserId, body.courierId)));
    const settled = settlementViolation(BigInt(owedRow?.v ?? '0'), counted);
    if (!settled.ok) return err(settled.code, settled.message);
  }

  const [remittance] = await ctx.tx
    .insert(cashRemittances)
    .values({
      companyId: ctx.companyId,
      courierUserId: body.courierId,
      declaredCents: declared,
      countedCents: counted,
      discrepancyCents: discrepancy(declared, counted),
      discrepancyNote: body.discrepancyNote ?? null,
      confirmedBy: body.confirmedBy,
      idempotencyKey: body.idempotencyKey ?? null,
      createdBy: ctx.userId,
    })
    .returning();
  if (!remittance) throw new Error('insert remittance returned no row');

  if (ids.length > 0) {
    await ctx.tx
      .update(cashCollections)
      .set({ state: 'remitted', remittanceId: remittance.id, updatedAt: new Date() })
      .where(and(eq(cashCollections.companyId, ctx.companyId), inArray(cashCollections.id, ids)));
  }
  await audit(ctx, {
    entity: 'cash.remittance',
    recordId: remittance.id,
    action: 'create',
    after: {
      courierId: body.courierId,
      declaredCents: declared.toString(),
      countedCents: body.countedCents,
      discrepancyCents: discrepancy(declared, counted).toString(),
      collectionIds: ids,
    },
  });
  return ok((await remittanceJsons(ctx.tx, ctx.companyId, [remittance]))[0]!);
}

export async function listRemittances(ctx: Ctx, query: z.infer<typeof remittancesQuery>): Promise<Result<RemittanceJson[]>> {
  const perm = requirePerm(ctx, 'cash.statement.read');
  if (!perm.ok) return perm;
  const conds: SQL[] = [eq(cashRemittances.companyId, ctx.companyId)];
  if (query.courierId) conds.push(eq(cashRemittances.courierUserId, query.courierId));
  const rows = await ctx.tx
    .select()
    .from(cashRemittances)
    .where(and(...conds))
    .orderBy(desc(cashRemittances.confirmedAt), asc(cashRemittances.id))
    .limit(query.limit)
    .offset(query.offset);
  return ok(await remittanceJsons(ctx.tx, ctx.companyId, rows));
}

// --- Deposits ----------------------------------------------------------------------------------------------------

export interface DepositJson {
  id: string;
  amountCents: string;
  bankRef: string | null;
  depositedAt: string;
  depositedBy: string;
  state: string;
  reversedAt: string | null;
  reversedBy: string | null;
  reverseReason: string | null;
}

function depositJson(d: typeof cashDeposits.$inferSelect): DepositJson {
  return {
    id: d.id,
    amountCents: d.amountCents.toString(),
    bankRef: d.bankRef,
    depositedAt: d.depositedAt.toISOString(),
    depositedBy: d.depositedBy,
    state: d.state,
    reversedAt: d.reversedAt ? d.reversedAt.toISOString() : null,
    reversedBy: d.reversedBy,
    reverseReason: d.reverseReason,
  };
}

export async function createDeposit(ctx: Ctx, body: z.infer<typeof depositBody>): Promise<Result<DepositJson>> {
  const perm = requirePerm(ctx, 'cash.deposit.write');
  if (!perm.ok) return perm;
  // The desk lock also serialises same-key replays, so the key check below is race-free.
  await lockScope(ctx.tx, ctx.companyId, DESK_SCOPE);

  if (body.idempotencyKey) {
    const [existing] = await ctx.tx
      .select()
      .from(cashDeposits)
      .where(and(eq(cashDeposits.companyId, ctx.companyId), eq(cashDeposits.idempotencyKey, body.idempotencyKey)))
      .limit(1);
    if (existing) return ok(depositJson(existing));
  }

  const depositor = await requireMember(ctx.tx, ctx.companyId, body.depositedBy, 'depositedBy');
  if (!depositor.ok) return depositor;
  const amount = parseCents(body.amountCents)!;
  const desk = await cashDeskNow(ctx.tx, ctx.companyId);
  if (amount > desk) return err('EXCEEDS_BALANCE', MSG.cashDeskExceeded);

  const [row] = await ctx.tx
    .insert(cashDeposits)
    .values({
      companyId: ctx.companyId,
      amountCents: amount,
      bankRef: body.bankRef ?? null,
      depositedBy: body.depositedBy,
      state: 'posted',
      idempotencyKey: body.idempotencyKey ?? null,
      createdBy: ctx.userId,
    })
    .returning();
  if (!row) throw new Error('insert deposit returned no row');
  await audit(ctx, { entity: 'cash.deposit', recordId: row.id, action: 'create', after: { amountCents: body.amountCents, bankRef: body.bankRef ?? null } });
  return ok(depositJson(row));
}

export async function reverseDeposit(ctx: Ctx, id: string, body: z.infer<typeof reverseBody>): Promise<Result<DepositJson>> {
  const perm = requirePerm(ctx, 'cash.deposit.write');
  if (!perm.ok) return perm;
  await lockScope(ctx.tx, ctx.companyId, DESK_SCOPE);
  const [row] = await ctx.tx
    .select()
    .from(cashDeposits)
    .where(and(eq(cashDeposits.companyId, ctx.companyId), eq(cashDeposits.id, id)))
    .for('update');
  if (!row) return err('NOT_FOUND', 'Deposit not found');
  if (row.state !== 'posted') return err('STATE', `Cannot reverse a deposit in state ${row.state}`);
  const reverser = await requireMember(ctx.tx, ctx.companyId, body.reversedBy, 'reversedBy');
  if (!reverser.ok) return reverser;

  const now = new Date();
  const [updated] = await ctx.tx
    .update(cashDeposits)
    .set({ state: 'reversed', reversedBy: body.reversedBy, reversedAt: now, reverseReason: body.reason, updatedAt: now })
    .where(eq(cashDeposits.id, id))
    .returning();
  await audit(ctx, { entity: 'cash.deposit', recordId: id, action: 'reverse', after: { reason: body.reason } });
  return ok(depositJson(updated!));
}

export async function listDeposits(ctx: Ctx, page: z.infer<typeof cashPageQuery>): Promise<Result<DepositJson[]>> {
  const perm = requirePerm(ctx, 'cash.statement.read');
  if (!perm.ok) return perm;
  const rows = await ctx.tx
    .select()
    .from(cashDeposits)
    .where(eq(cashDeposits.companyId, ctx.companyId))
    .orderBy(desc(cashDeposits.depositedAt), asc(cashDeposits.id))
    .limit(page.limit)
    .offset(page.offset);
  return ok(rows.map(depositJson));
}

// --- Payouts -----------------------------------------------------------------------------------------------------

export async function createPayout(ctx: Ctx, body: z.infer<typeof payoutBody>): Promise<Result<unknown>> {
  const perm = requirePerm(ctx, 'cash.payout.write');
  if (!perm.ok) return perm;

  // Key lock first, so two payouts with one key (even to different dealers) never both reach the unique index.
  // Then the dealer row (serialises payouts to one dealer), then the cash desk when the payout is in cash.
  if (body.idempotencyKey) await lockScope(ctx.tx, ctx.companyId, `payout-key:${body.idempotencyKey}`);
  const [dealer] = await ctx.tx
    .select({ id: dealers.id })
    .from(dealers)
    .where(and(eq(dealers.companyId, ctx.companyId), eq(dealers.id, body.dealerId)))
    .for('update');
  if (!dealer) return err('VALIDATION', 'dealerId must be an existing dealer');
  if (body.method === 'cash') await lockScope(ctx.tx, ctx.companyId, DESK_SCOPE);

  if (body.idempotencyKey) {
    const [existing] = await ctx.tx
      .select()
      .from(cashPayouts)
      .where(and(eq(cashPayouts.companyId, ctx.companyId), eq(cashPayouts.idempotencyKey, body.idempotencyKey)))
      .limit(1);
    if (existing) return ok(payoutJson(existing));
  }

  const payer = await requireMember(ctx.tx, ctx.companyId, body.paidBy, 'paidBy');
  if (!payer.ok) return payer;
  const amount = parseCents(body.amountCents)!;
  const eligible = await dealerEligibleNow(ctx.tx, ctx.companyId, body.dealerId);
  if (amount > eligible) return err('EXCEEDS_BALANCE', MSG.eligibleExceeded);
  if (body.method === 'cash') {
    const desk = await cashDeskNow(ctx.tx, ctx.companyId);
    if (amount > desk) return err('EXCEEDS_BALANCE', MSG.cashDeskExceeded);
  }

  const [row] = await ctx.tx
    .insert(cashPayouts)
    .values({
      companyId: ctx.companyId,
      dealerId: body.dealerId,
      amountCents: amount,
      method: body.method,
      reference: body.reference ?? null,
      paidBy: body.paidBy,
      state: 'posted',
      idempotencyKey: body.idempotencyKey ?? null,
      createdBy: ctx.userId,
    })
    .returning();
  if (!row) throw new Error('insert payout returned no row');
  await audit(ctx, {
    entity: 'cash.payout',
    recordId: row.id,
    action: 'create',
    after: { dealerId: body.dealerId, amountCents: body.amountCents, method: body.method, reference: body.reference ?? null },
  });
  return ok(payoutJson(row));
}

export async function reversePayout(ctx: Ctx, id: string, body: z.infer<typeof reverseBody>): Promise<Result<unknown>> {
  const perm = requirePerm(ctx, 'cash.payout.write');
  if (!perm.ok) return perm;
  const [target] = await ctx.tx
    .select({ dealerId: cashPayouts.dealerId, method: cashPayouts.method })
    .from(cashPayouts)
    .where(and(eq(cashPayouts.companyId, ctx.companyId), eq(cashPayouts.id, id)))
    .limit(1);
  if (!target) return err('NOT_FOUND', 'Payout not found');
  // Same lock order as createPayout.
  await ctx.tx.select({ id: dealers.id }).from(dealers).where(eq(dealers.id, target.dealerId)).for('update');
  if (target.method === 'cash') await lockScope(ctx.tx, ctx.companyId, DESK_SCOPE);

  const [row] = await ctx.tx
    .select()
    .from(cashPayouts)
    .where(and(eq(cashPayouts.companyId, ctx.companyId), eq(cashPayouts.id, id)))
    .for('update');
  if (!row) return err('NOT_FOUND', 'Payout not found');
  if (row.state !== 'posted') return err('STATE', `Cannot reverse a payout in state ${row.state}`);
  const reverser = await requireMember(ctx.tx, ctx.companyId, body.reversedBy, 'reversedBy');
  if (!reverser.ok) return reverser;

  const now = new Date();
  const [updated] = await ctx.tx
    .update(cashPayouts)
    .set({ state: 'reversed', reversedBy: body.reversedBy, reversedAt: now, reverseReason: body.reason, updatedAt: now })
    .where(eq(cashPayouts.id, id))
    .returning();
  await audit(ctx, { entity: 'cash.payout', recordId: id, action: 'reverse', after: { reason: body.reason } });
  return ok(payoutJson(updated!));
}

export async function listPayouts(ctx: Ctx, query: z.infer<typeof payoutsQuery>): Promise<Result<unknown[]>> {
  const perm = requirePerm(ctx, 'cash.statement.read');
  if (!perm.ok) return perm;
  const conds: SQL[] = [eq(cashPayouts.companyId, ctx.companyId)];
  if (query.dealerId) conds.push(eq(cashPayouts.dealerId, query.dealerId));
  const rows = await ctx.tx
    .select()
    .from(cashPayouts)
    .where(and(...conds))
    .orderBy(desc(cashPayouts.paidAt), asc(cashPayouts.id))
    .limit(query.limit)
    .offset(query.offset);
  return ok(rows.map(payoutJson));
}
