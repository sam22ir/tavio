// Dealers (marketplace Phase 1): the owner or admin creates, lists and edits the dealers that sell through this company.
import { and, asc, eq, ilike, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import type { Ctx } from '@/core/ctx';
import { audit } from '@/core/audit';
import { requirePerm } from '@/core/perms';
import { err, ok, type AppError, type Result } from '@/core/result';
import type { ListQuery, ListResult, Row } from '@/core/entities/types';
import { dealers } from '@/core/db/schema';

export const DEALER_WRITE = 'platform.dealer.write';
export const MISSED_PAYMENT_RULES = ['paid_from_collected', 'revora_guarantees'] as const;

const checkbox = z.preprocess((v) => v === 'on' || v === 'true' || v === true, z.boolean());
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : null));

/** Form and action input. commission is in basis points (100 = 1%). */
export const dealerInput = z.object({
  name: z.string().trim().min(2).max(120),
  code: z
    .string()
    .trim()
    .min(2)
    .max(32)
    .regex(/^[A-Za-z0-9_-]+$/, { message: 'letters, digits, dash or underscore only' })
    .transform((v) => v.toUpperCase()),
  commissionBps: z.coerce.number().int().min(0).max(10000),
  missedPaymentRule: z.enum(MISSED_PAYMENT_RULES),
  payoutSchedule: z.string().trim().min(1).max(40),
  faciliteAllowed: checkbox,
  agreementRef: optionalText(120),
  active: checkbox,
});
export type DealerInput = z.infer<typeof dealerInput>;
export const dealerUpdateInput = dealerInput.extend({ id: z.uuid() });

function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

function isUniqueViolation(e: unknown): boolean {
  const code = (e as { code?: unknown })?.code ?? (e as { cause?: { code?: unknown } })?.cause?.code;
  return code === '23505';
}

/** Dealers are never managers of dealers: a dealer ctx is refused even if it somehow held the permission. */
function dealerAdminRefusal(ctx: Ctx): { ok: false; error: AppError } | null {
  const perm = requirePerm(ctx, DEALER_WRITE);
  if (!perm.ok) return { ok: false, error: perm.error };
  if (ctx.dealerId !== null) return { ok: false, error: { code: 'FORBIDDEN', message: 'dealers cannot manage dealers' } };
  return null;
}

export async function listDealers(ctx: Ctx, q: ListQuery): Promise<Result<ListResult>> {
  const refusal = dealerAdminRefusal(ctx);
  if (refusal) return refusal;
  const conds: SQL[] = [eq(dealers.companyId, ctx.companyId)];
  if (q.q) {
    const pattern = `%${escapeLike(q.q)}%`;
    const search = or(ilike(dealers.name, pattern), ilike(dealers.code, pattern));
    if (search) conds.push(search);
  }
  const where = and(...conds);
  const [countRow] = await ctx.tx.select({ n: sql<number>`count(*)::int` }).from(dealers).where(where);
  const rows = await ctx.tx
    .select()
    .from(dealers)
    .where(where)
    .orderBy(asc(dealers.name), asc(dealers.id))
    .limit(q.pageSize)
    .offset((q.page - 1) * q.pageSize);
  return ok({ rows: rows as Row[], total: countRow?.n ?? 0, page: q.page, pageSize: q.pageSize });
}

export async function getDealer(ctx: Ctx, id: string): Promise<Result<Row>> {
  const refusal = dealerAdminRefusal(ctx);
  if (refusal) return refusal;
  const [row] = await ctx.tx
    .select()
    .from(dealers)
    .where(and(eq(dealers.id, id), eq(dealers.companyId, ctx.companyId)))
    .limit(1);
  if (!row) return err('NOT_FOUND', 'dealer not found');
  return ok(row as Row);
}

export async function createDealer(ctx: Ctx, input: DealerInput): Promise<Result<{ id: string }>> {
  const refusal = dealerAdminRefusal(ctx);
  if (refusal) return refusal;
  try {
    const [row] = await ctx.tx
      .insert(dealers)
      .values({
        companyId: ctx.companyId,
        createdBy: ctx.userId,
        name: input.name,
        code: input.code,
        commissionBps: input.commissionBps,
        missedPaymentRule: input.missedPaymentRule,
        payoutSchedule: input.payoutSchedule,
        faciliteAllowed: input.faciliteAllowed,
        agreementRef: input.agreementRef,
        active: input.active,
      })
      .returning({ id: dealers.id });
    if (!row) return err('INTERNAL', 'insert failed');
    await audit(ctx, { entity: 'platform.dealer', recordId: row.id, action: 'create', after: input });
    return ok({ id: row.id });
  } catch (e) {
    if (isUniqueViolation(e)) return err('CONFLICT', 'dealer code already used', { field: 'code' });
    throw e;
  }
}

export async function updateDealer(ctx: Ctx, input: DealerInput & { id: string }): Promise<Result<{ id: string }>> {
  const refusal = dealerAdminRefusal(ctx);
  if (refusal) return refusal;
  const [before] = await ctx.tx
    .select()
    .from(dealers)
    .where(and(eq(dealers.id, input.id), eq(dealers.companyId, ctx.companyId)))
    .for('update');
  if (!before) return err('NOT_FOUND', 'dealer not found');
  try {
    await ctx.tx
      .update(dealers)
      .set({
        name: input.name,
        code: input.code,
        commissionBps: input.commissionBps,
        missedPaymentRule: input.missedPaymentRule,
        payoutSchedule: input.payoutSchedule,
        faciliteAllowed: input.faciliteAllowed,
        agreementRef: input.agreementRef,
        active: input.active,
        updatedAt: new Date(),
      })
      .where(eq(dealers.id, input.id));
  } catch (e) {
    if (isUniqueViolation(e)) return err('CONFLICT', 'dealer code already used', { field: 'code' });
    throw e;
  }
  await audit(ctx, { entity: 'platform.dealer', recordId: input.id, action: 'update', before, after: input });
  return ok({ id: input.id });
}
