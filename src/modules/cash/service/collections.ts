// Collections: create, assign, collect, fail, cancel, receive, list and get.
// Every mutation: permission check, row lock (FOR UPDATE), state guard, writes, audit row. Errors return before any write.
import { and, asc, desc, eq, ilike, or, type SQL } from 'drizzle-orm';
import type { Ctx } from '@/core/ctx';
import type { Tx } from '@/core/db/types';
import { audit } from '@/core/audit';
import { requirePerm } from '@/core/perms';
import { nextNumber } from '@/core/sequences';
import { err, ok, type Result } from '@/core/result';
import { dealers, users } from '@/core/db/schema';
import { cashCollections, cashSplits } from '../schema';
import type { z } from 'zod';
import {
  assignBody,
  cancelBody,
  collectBody,
  collectionsQuery,
  createCollectionBody,
  failBody,
  receiveBody,
} from './input';
import { collectionActionAllowed, parseCents, splitAmount, assertSplitSums, MSG } from './rules';
import {
  collectionSelect,
  lockCollection,
  lockScope,
  readCollection,
  requireActiveDealer,
  requireCourier,
  requireMember,
  toCollectionJson,
  type CollectionJson,
} from './shared';
type CollectionRow = NonNullable<Awaited<ReturnType<typeof lockCollection>>>;

const now = () => new Date();

/** Reads the dealer's commission rate at this moment. The rate is stored on the split, so later changes do not move it. */
async function dealerCommissionBps(tx: Tx, companyId: string, dealerId: string): Promise<number> {
  const [row] = await tx
    .select({ commissionBps: dealers.commissionBps })
    .from(dealers)
    .where(and(eq(dealers.companyId, companyId), eq(dealers.id, dealerId)))
    .limit(1);
  if (!row) throw new Error('split: dealer missing');
  return row.commissionBps;
}

/** Writes the split for an amount that is settled to the dealer. Asserts commission + payable = amount. */
async function writeSplit(
  ctx: Ctx,
  collection: CollectionRow,
  amount: bigint,
): Promise<void> {
  if (collection.dealerId === null) return;
  const bps = await dealerCommissionBps(ctx.tx, ctx.companyId, collection.dealerId);
  const split = splitAmount(amount, bps);
  assertSplitSums(amount, split);
  await ctx.tx.insert(cashSplits).values({
    companyId: ctx.companyId,
    collectionId: collection.id,
    dealerId: collection.dealerId,
    commissionBpsUsed: bps,
    commissionCents: split.commissionCents,
    payableCents: split.payableCents,
    createdBy: ctx.userId,
  });
}

// --- Create --------------------------------------------------------------------------------------------------

export async function createCollection(
  ctx: Ctx,
  body: z.infer<typeof createCollectionBody>,
): Promise<Result<CollectionJson>> {
  const perm = requirePerm(ctx, 'cash.collection.write');
  if (!perm.ok) return perm;

  // Replay first: a repeat with the same key returns the original row, whatever else changed.
  if (body.idempotencyKey) {
    await lockScope(ctx.tx, ctx.companyId, `collection-key:${body.idempotencyKey}`);
    const [existing] = await ctx.tx
      .select({ id: cashCollections.id })
      .from(cashCollections)
      .where(and(eq(cashCollections.companyId, ctx.companyId), eq(cashCollections.idempotencyKey, body.idempotencyKey)))
      .limit(1);
    if (existing) {
      const json = await readCollection(ctx.tx, ctx.companyId, existing.id);
      if (json) return ok(json);
    }
  }

  if (body.dealerId) {
    const dealer = await requireActiveDealer(ctx.tx, ctx.companyId, body.dealerId);
    if (!dealer.ok) return dealer;
  }
  let createdBy = ctx.userId;
  if (body.createdBy) {
    const member = await requireMember(ctx.tx, ctx.companyId, body.createdBy, 'createdBy');
    if (!member.ok) return member;
    createdBy = body.createdBy;
  }

  const reference = await nextNumber(ctx, 'cash.collection', { prefix: 'CSH-{YYYY}-', padding: 5 });
  const [row] = await ctx.tx
    .insert(cashCollections)
    .values({
      companyId: ctx.companyId,
      reference,
      method: body.method,
      state: 'expected',
      expectedCents: parseCents(body.expectedCents)!,
      dealerId: body.dealerId ?? null,
      orderId: body.orderId ?? null,
      orderRef: body.orderRef,
      customerName: body.customerName,
      customerPhone: body.customerPhone ?? null,
      customerAddress: body.customerAddress ?? null,
      wilaya: body.wilaya ?? null,
      needsReview: false,
      idempotencyKey: body.idempotencyKey ?? null,
      createdBy,
    })
    .returning({ id: cashCollections.id });
  if (!row) throw new Error('insert collection returned no row');

  await audit(ctx, {
    entity: 'cash.collection',
    recordId: row.id,
    action: 'create',
    after: { reference, method: body.method, state: 'expected', expectedCents: body.expectedCents, dealerId: body.dealerId ?? null },
  });
  const json = await readCollection(ctx.tx, ctx.companyId, row.id);
  if (!json) throw new Error('created collection not readable');
  return ok(json);
}

// --- Transitions ----------------------------------------------------------------------------------------------

async function loadForAction(
  ctx: Ctx,
  id: string,
  action: Parameters<typeof collectionActionAllowed>[0],
): Promise<Result<CollectionRow>> {
  const row = await lockCollection(ctx.tx, ctx.companyId, id);
  if (!row) return err('NOT_FOUND', 'Collection not found');
  const guard = collectionActionAllowed(action, row.method as 'cod' | 'transfer', row.state as Parameters<typeof collectionActionAllowed>[2]);
  if (!guard.ok) return err(guard.code, guard.message);
  return ok(row);
}

export async function assignCollection(ctx: Ctx, id: string, body: z.infer<typeof assignBody>): Promise<Result<CollectionJson>> {
  const perm = requirePerm(ctx, 'cash.collection.write');
  if (!perm.ok) return perm;
  const loaded = await loadForAction(ctx, id, 'assign');
  if (!loaded.ok) return loaded;
  const courier = await requireCourier(ctx.tx, ctx.companyId, body.courierId);
  if (!courier.ok) return courier;

  await ctx.tx
    .update(cashCollections)
    .set({ courierUserId: body.courierId, assignedAt: now(), state: 'assigned', updatedAt: now() })
    .where(eq(cashCollections.id, id));
  await audit(ctx, { entity: 'cash.collection', recordId: id, action: 'assign', after: { courierId: body.courierId } });
  return ok((await readCollection(ctx.tx, ctx.companyId, id))!);
}

export async function collectCollection(ctx: Ctx, id: string, body: z.infer<typeof collectBody>): Promise<Result<CollectionJson>> {
  const perm = requirePerm(ctx, 'cash.collection.collect');
  if (!perm.ok) return perm;
  const loaded = await loadForAction(ctx, id, 'collect');
  if (!loaded.ok) return loaded;
  const row = loaded.value;
  if (row.courierUserId !== body.courierId) return err('FORBIDDEN', MSG.courierMismatch);
  const collected = parseCents(body.collectedCents)!;
  if (collected !== row.expectedCents) return err('VALIDATION', 'collectedCents must equal the expected amount');

  await ctx.tx
    .update(cashCollections)
    .set({ state: 'collected', collectedCents: collected, collectedAt: now(), updatedAt: now() })
    .where(eq(cashCollections.id, id));
  await writeSplit(ctx, row, collected);
  await audit(ctx, { entity: 'cash.collection', recordId: id, action: 'collect', after: { collectedCents: body.collectedCents } });
  return ok((await readCollection(ctx.tx, ctx.companyId, id))!);
}

export async function failCollection(ctx: Ctx, id: string, body: z.infer<typeof failBody>): Promise<Result<CollectionJson>> {
  const perm = requirePerm(ctx, 'cash.collection.collect');
  if (!perm.ok) return perm;
  const loaded = await loadForAction(ctx, id, 'fail');
  if (!loaded.ok) return loaded;
  if (body.courierId !== undefined && loaded.value.courierUserId !== body.courierId) {
    return err('FORBIDDEN', MSG.courierMismatch);
  }

  await ctx.tx
    .update(cashCollections)
    .set({ state: 'failed', failureReason: body.reason, updatedAt: now() })
    .where(eq(cashCollections.id, id));
  await audit(ctx, { entity: 'cash.collection', recordId: id, action: 'fail', after: { reason: body.reason } });
  return ok((await readCollection(ctx.tx, ctx.companyId, id))!);
}

export async function cancelCollection(ctx: Ctx, id: string, body: z.infer<typeof cancelBody>): Promise<Result<CollectionJson>> {
  const perm = requirePerm(ctx, 'cash.collection.write');
  if (!perm.ok) return perm;
  const loaded = await loadForAction(ctx, id, 'cancel');
  if (!loaded.ok) return loaded;

  await ctx.tx
    .update(cashCollections)
    .set({ state: 'cancelled', note: body.reason ?? loaded.value.note, updatedAt: now() })
    .where(eq(cashCollections.id, id));
  await audit(ctx, { entity: 'cash.collection', recordId: id, action: 'cancel', after: { reason: body.reason ?? null } });
  return ok((await readCollection(ctx.tx, ctx.companyId, id))!);
}

/**
 * Transfer received. Sets collected_cents to the RECEIVED amount so every sum reads one column. The difference is kept,
 * needs_review is set when it is not zero, and the split uses the received amount.
 */
export async function receiveCollection(ctx: Ctx, id: string, body: z.infer<typeof receiveBody>): Promise<Result<CollectionJson>> {
  const perm = requirePerm(ctx, 'cash.transfer.confirm');
  if (!perm.ok) return perm;
  const loaded = await loadForAction(ctx, id, 'receive');
  if (!loaded.ok) return loaded;
  const row = loaded.value;
  const confirmer = await requireMember(ctx.tx, ctx.companyId, body.confirmedBy, 'confirmedBy');
  if (!confirmer.ok) return confirmer;

  const received = parseCents(body.amountCents)!;
  const difference = received - row.expectedCents;
  await ctx.tx
    .update(cashCollections)
    .set({
      state: 'received',
      collectedCents: received,
      receivedAt: now(),
      bankRef: body.bankRef,
      differenceCents: difference,
      needsReview: difference !== 0n,
      updatedAt: now(),
    })
    .where(eq(cashCollections.id, id));
  await writeSplit(ctx, row, received);
  await audit(ctx, {
    entity: 'cash.collection',
    recordId: id,
    action: 'receive',
    after: { amountCents: body.amountCents, bankRef: body.bankRef, confirmedBy: body.confirmedBy, differenceCents: difference.toString() },
  });
  return ok((await readCollection(ctx.tx, ctx.companyId, id))!);
}

// --- Reads --------------------------------------------------------------------------------------------------

export async function getCollectionRest(ctx: Ctx, id: string): Promise<Result<CollectionJson>> {
  const perm = requirePerm(ctx, 'cash.collection.read');
  if (!perm.ok) return perm;
  const json = await readCollection(ctx.tx, ctx.companyId, id);
  return json ? ok(json) : err('NOT_FOUND', 'Collection not found');
}

function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

export async function listCollectionsRest(
  ctx: Ctx,
  rawQuery: z.infer<typeof collectionsQuery>,
): Promise<Result<CollectionJson[]>> {
  const perm = requirePerm(ctx, 'cash.collection.read');
  if (!perm.ok) return perm;
  const conds: SQL[] = [eq(cashCollections.companyId, ctx.companyId)];
  if (rawQuery.state) conds.push(eq(cashCollections.state, rawQuery.state));
  if (rawQuery.courierId) conds.push(eq(cashCollections.courierUserId, rawQuery.courierId));
  if (rawQuery.dealerId) conds.push(eq(cashCollections.dealerId, rawQuery.dealerId));
  if (rawQuery.method) conds.push(eq(cashCollections.method, rawQuery.method));
  if (rawQuery.q) {
    const p = likePattern(rawQuery.q);
    const match = or(ilike(cashCollections.reference, p), ilike(cashCollections.customerName, p), ilike(cashCollections.orderRef, p));
    if (match) conds.push(match);
  }
  const rows = await ctx.tx
    .select(collectionSelect)
    .from(cashCollections)
    .leftJoin(dealers, eq(dealers.id, cashCollections.dealerId))
    .leftJoin(users, eq(users.id, cashCollections.courierUserId))
    .leftJoin(cashSplits, eq(cashSplits.collectionId, cashCollections.id))
    .where(and(...conds))
    .orderBy(desc(cashCollections.createdAt), asc(cashCollections.id))
    .limit(rawQuery.limit)
    .offset(rawQuery.offset);
  return ok(rows.map((r) => toCollectionJson(r as unknown as Record<string, unknown>)));
}
