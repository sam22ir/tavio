// Late penalties (pénalités de retard). Runs from the daily job. Off when contract_settings.late_penalty_rate is null.
// Each overdue installment gets at most one charge per calendar month. The charge is added to the installment
// amount (so it is due) and the penalty component is kept in penalty_cents.
// ⚠ Penalty rule needs accountant and legal verification (à vérifier).
import { randomUUID } from 'node:crypto';
import { and, eq, lt } from 'drizzle-orm';
import type { Ctx } from '@/core/ctx';
import { emit } from '@/core/events';
import type { Cents } from '@/core/money';
import { creditContracts, creditInstallments } from '../schema';
import { loadContractSettings } from './clauses';
import { latePenaltyCents, penaltyDue } from './penalty-math';

const DAY_MS = 86_400_000;
const ZERO = BigInt(0);

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

export interface PenaltyRunResult {
  charged: number;
  totalCents: Cents;
}

export async function applyLatePenalties(ctx: Ctx, today: string): Promise<PenaltyRunResult> {
  const settings = await loadContractSettings(ctx);
  if (settings.latePenaltyRate === null) return { charged: 0, totalCents: ZERO };

  const rows = await ctx.tx
    .select({
      installmentId: creditInstallments.id,
      contractId: creditContracts.id,
      partnerId: creditContracts.partnerId,
      reference: creditContracts.reference,
      dueDate: creditInstallments.dueDate,
      amountCents: creditInstallments.amountCents,
      paidCents: creditInstallments.paidCents,
      penaltyMonth: creditInstallments.penaltyMonth,
    })
    .from(creditInstallments)
    .innerJoin(creditContracts, eq(creditContracts.id, creditInstallments.contractId))
    .where(and(
      eq(creditInstallments.companyId, ctx.companyId),
      eq(creditContracts.state, 'active'),
      lt(creditInstallments.dueDate, today),
    ))
    .for('update', { of: creditInstallments });

  let charged = 0;
  let totalCents = ZERO;
  for (const row of rows) {
    if (row.paidCents >= row.amountCents) continue;
    if (!penaltyDue(row.penaltyMonth, today)) continue;
    const open = row.amountCents - row.paidCents;
    const penalty = latePenaltyCents({
      openCents: open,
      ratePercent: settings.latePenaltyRate,
      daysLate: daysBetween(row.dueDate, today),
    });
    if (penalty <= ZERO) continue;

    const [current] = await ctx.tx
      .select({ penaltyCents: creditInstallments.penaltyCents })
      .from(creditInstallments)
      .where(eq(creditInstallments.id, row.installmentId));
    await ctx.tx
      .update(creditInstallments)
      .set({
        amountCents: row.amountCents + penalty,
        penaltyCents: (current?.penaltyCents ?? ZERO) + penalty,
        penaltyMonth: today.slice(0, 7),
      })
      .where(eq(creditInstallments.id, row.installmentId));

    charged += 1;
    totalCents += penalty;
    await emit(ctx, {
      name: 'credit_sales.penalty.charged',
      payload: {
        penaltyId: randomUUID(),
        contractId: row.contractId,
        partnerId: row.partnerId,
        reference: row.reference,
        installmentId: row.installmentId,
        penaltyCents: penalty.toString(),
      },
    });
  }
  return { charged, totalCents };
}
