// Loads the current schedule of a contract (superseded rows excluded) under the caller's transaction.
import { and, asc, eq, isNull } from 'drizzle-orm';
import type { Ctx } from '@/core/ctx';
import { creditInstallments, type CreditInstallment } from '../schema';

export async function loadLiveInstallments(ctx: Ctx, contractId: string, lock = false): Promise<CreditInstallment[]> {
  const base = ctx.tx
    .select()
    .from(creditInstallments)
    .where(and(
      eq(creditInstallments.companyId, ctx.companyId),
      eq(creditInstallments.contractId, contractId),
      isNull(creditInstallments.supersededAt),
    ))
    .orderBy(asc(creditInstallments.seq));
  return lock ? base.for('update') : base;
}
