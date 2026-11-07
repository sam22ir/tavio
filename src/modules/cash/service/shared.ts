// Helpers shared by the cash services: idempotency locks, member checks and the collection read model.
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Ctx } from '@/core/ctx';
import type { Tx } from '@/core/db/types';
import { getDb } from '@/core/db/client';
import { companyModules, dealers, memberships, roles, users } from '@/core/db/schema';
import { err, ok, type Result } from '@/core/result';
import { cashCollections, cashSplits } from '../schema';

/** Serialises the mutations that share an idempotency key (or the cash desk) for the rest of the transaction. */
export async function lockScope(tx: Tx, companyId: string, scope: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`${companyId}:${scope}`}, 0))`);
}

/** Module gate for the REST routes: the company must have 'cash' enabled. */
export async function cashModuleEnabled(ctx: Ctx): Promise<Result<void>> {
  const [row] = await ctx.tx
    .select({ enabled: companyModules.enabled })
    .from(companyModules)
    .where(and(eq(companyModules.companyId, ctx.companyId), eq(companyModules.moduleId, 'cash')))
    .limit(1);
  if (!row?.enabled) return err('MODULE_DISABLED', 'Module cash is disabled', { module: 'cash' });
  return ok(undefined);
}

export interface MemberInfo {
  userId: string;
  roleKey: string;
  dealerId: string | null;
}

/**
 * Display names for users, restricted to members of this company. The app role (tavio_app) has no access to `users`
 * on purpose (it holds auth data), so names are read on the owner connection like core/tenancy/members.ts does, never
 * inside the tenant transaction. Only ever called with ids that already came from tenant-scoped rows.
 */
export async function userNames(companyId: string, ids: readonly (string | null | undefined)[]): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.filter((v): v is string => !!v))];
  if (wanted.length === 0) return new Map();
  const rows = await getDb()
    .select({ id: users.id, name: users.name })
    .from(users)
    .innerJoin(memberships, and(eq(memberships.userId, users.id), eq(memberships.companyId, companyId)))
    .where(inArray(users.id, wanted));
  return new Map(rows.map((r) => [r.id, r.name] as const));
}

/** Fills `courierName` on collection rows from one names lookup. */
export async function withCourierNames(companyId: string, items: CollectionJson[]): Promise<CollectionJson[]> {
  const names = await userNames(companyId, items.map((i) => i.courierId));
  for (const item of items) item.courierName = item.courierId ? (names.get(item.courierId) ?? null) : null;
  return items;
}

/** The active membership of a user in this company, or null. */
export async function findActiveMember(tx: Tx, companyId: string, userId: string): Promise<MemberInfo | null> {
  const [row] = await tx
    .select({ userId: memberships.userId, roleKey: roles.key, dealerId: memberships.dealerId })
    .from(memberships)
    .innerJoin(roles, eq(roles.id, memberships.roleId))
    .where(and(eq(memberships.companyId, companyId), eq(memberships.userId, userId), eq(memberships.status, 'active')))
    .limit(1);
  return row ?? null;
}

/** An active courier member (role courier) or a validation error. */
export async function requireCourier(tx: Tx, companyId: string, userId: string): Promise<Result<MemberInfo>> {
  const member = await findActiveMember(tx, companyId, userId);
  if (!member || member.roleKey !== 'courier') return err('VALIDATION', 'courierId must be an active courier');
  return ok(member);
}

/** An active member of any role (used for createdBy, confirmedBy, paidBy, depositedBy, reversedBy). */
export async function requireMember(tx: Tx, companyId: string, userId: string, field: string): Promise<Result<MemberInfo>> {
  const member = await findActiveMember(tx, companyId, userId);
  if (!member) return err('VALIDATION', `${field} must be an active member of the company`);
  return ok(member);
}

/** The dealer, when it exists in this company and is active. */
export async function requireActiveDealer(
  tx: Tx,
  companyId: string,
  dealerId: string,
): Promise<Result<{ id: string; name: string; commissionBps: number }>> {
  const [row] = await tx
    .select({ id: dealers.id, name: dealers.name, commissionBps: dealers.commissionBps, active: dealers.active })
    .from(dealers)
    .where(and(eq(dealers.companyId, companyId), eq(dealers.id, dealerId)))
    .limit(1);
  if (!row) return err('VALIDATION', 'dealerId must be an existing dealer');
  if (!row.active) return err('VALIDATION', 'dealerId must be an active dealer');
  return ok({ id: row.id, name: row.name, commissionBps: row.commissionBps });
}

// --- Collection read model ---------------------------------------------------------------------------------

/** Columns for the collection read model. Joins: dealer name, courier name, the split. */
export const collectionSelect = {
  id: cashCollections.id,
  reference: cashCollections.reference,
  method: cashCollections.method,
  state: cashCollections.state,
  expectedCents: cashCollections.expectedCents,
  collectedCents: cashCollections.collectedCents,
  dealerId: cashCollections.dealerId,
  dealerName: dealers.name,
  orderId: cashCollections.orderId,
  orderRef: cashCollections.orderRef,
  customerName: cashCollections.customerName,
  customerPhone: cashCollections.customerPhone,
  customerAddress: cashCollections.customerAddress,
  wilaya: cashCollections.wilaya,
  courierId: cashCollections.courierUserId,
  assignedAt: cashCollections.assignedAt,
  collectedAt: cashCollections.collectedAt,
  receivedAt: cashCollections.receivedAt,
  bankRef: cashCollections.bankRef,
  differenceCents: cashCollections.differenceCents,
  needsReview: cashCollections.needsReview,
  remittanceId: cashCollections.remittanceId,
  failureReason: cashCollections.failureReason,
  note: cashCollections.note,
  createdAt: cashCollections.createdAt,
  splitBps: cashSplits.commissionBpsUsed,
  splitCommission: cashSplits.commissionCents,
  splitPayable: cashSplits.payableCents,
};

const iso = (d: Date | null): string | null => (d ? d.toISOString() : null);
const str = (v: bigint | null): string | null => (v === null ? null : v.toString());

export interface CollectionJson {
  id: string;
  reference: string;
  method: string;
  state: string;
  expectedCents: string;
  collectedCents: string | null;
  dealerId: string | null;
  dealerName: string | null;
  orderId: string | null;
  orderRef: string;
  customerName: string;
  customerPhone: string | null;
  customerAddress: string | null;
  wilaya: string | null;
  courierId: string | null;
  courierName: string | null;
  assignedAt: string | null;
  collectedAt: string | null;
  receivedAt: string | null;
  bankRef: string | null;
  differenceCents: string | null;
  needsReview: boolean;
  remittanceId: string | null;
  failureReason: string | null;
  note: string | null;
  createdAt: string;
  split: { commissionBps: number; commissionCents: string; payableCents: string } | null;
}

/** Maps a joined row to the contract's collection shape. Money as decimal strings, dates as ISO. */
export function toCollectionJson(row: Record<string, unknown>): CollectionJson {
  const r = row as unknown as Record<string, unknown> & {
    expectedCents: bigint;
    collectedCents: bigint | null;
    differenceCents: bigint | null;
    assignedAt: Date | null;
    collectedAt: Date | null;
    receivedAt: Date | null;
    createdAt: Date;
    splitBps: number | null;
    splitCommission: bigint | null;
    splitPayable: bigint | null;
  };
  return {
    id: r.id as string,
    reference: r.reference as string,
    method: r.method as string,
    state: r.state as string,
    expectedCents: r.expectedCents.toString(),
    collectedCents: str(r.collectedCents),
    dealerId: (r.dealerId as string | null) ?? null,
    dealerName: (r.dealerName as string | null) ?? null,
    orderId: (r.orderId as string | null) ?? null,
    orderRef: r.orderRef as string,
    customerName: r.customerName as string,
    customerPhone: (r.customerPhone as string | null) ?? null,
    customerAddress: (r.customerAddress as string | null) ?? null,
    wilaya: (r.wilaya as string | null) ?? null,
    courierId: (r.courierId as string | null) ?? null,
    courierName: null, // filled by withCourierNames (users is not readable under the app role)
    assignedAt: iso(r.assignedAt),
    collectedAt: iso(r.collectedAt),
    receivedAt: iso(r.receivedAt),
    bankRef: (r.bankRef as string | null) ?? null,
    differenceCents: str(r.differenceCents),
    needsReview: r.needsReview as boolean,
    remittanceId: (r.remittanceId as string | null) ?? null,
    failureReason: (r.failureReason as string | null) ?? null,
    note: (r.note as string | null) ?? null,
    createdAt: r.createdAt.toISOString(),
    split:
      r.splitBps === null || r.splitBps === undefined
        ? null
        : {
            commissionBps: r.splitBps,
            commissionCents: str(r.splitCommission) as string,
            payableCents: str(r.splitPayable) as string,
          },
  };
}

/** One collection by id, joined to its dealer, courier and split. Null when not found in this tenant. */
export async function readCollection(tx: Tx, companyId: string, id: string): Promise<CollectionJson | null> {
  const rows = await tx
    .select(collectionSelect)
    .from(cashCollections)
    .leftJoin(dealers, eq(dealers.id, cashCollections.dealerId))
    .leftJoin(cashSplits, eq(cashSplits.collectionId, cashCollections.id))
    .where(and(eq(cashCollections.companyId, companyId), eq(cashCollections.id, id)))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  const [json] = await withCourierNames(companyId, [toCollectionJson(row as unknown as Record<string, unknown>)]);
  return json ?? null;
}

/** Locks one collection row for the rest of the transaction. Null when not found. */
export async function lockCollection(tx: Tx, companyId: string, id: string) {
  const [row] = await tx
    .select()
    .from(cashCollections)
    .where(and(eq(cashCollections.companyId, companyId), eq(cashCollections.id, id)))
    .for('update');
  return row ?? null;
}
