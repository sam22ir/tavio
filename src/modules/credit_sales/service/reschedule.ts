// Rescheduling (rééchelonnement). Paid money stays; the unpaid remainder is re-amortised over a new schedule,
// with an optional extra markup. Old unpaid rows are superseded, not deleted (history kept).
import { and, eq, max } from 'drizzle-orm';
import { audit } from '@/core/audit';
import type { Ctx } from '@/core/ctx';
import { emit } from '@/core/events';
import type { Cents } from '@/core/money';
import { requirePerm } from '@/core/perms';
import { postMessage } from '@/modules/chatter/service';
import { err, ok, type Result } from '@/core/result';
import { creditContractAmendments, creditContracts, creditInstallments } from '../schema';
import { loadContractForUpdate, type Frequency } from './contracts';
import { loadLiveInstallments } from './live-installments';
import { rescheduleBalance } from './reschedule-math';
import { buildSchedule, isIsoDate } from './schedule';

export interface RescheduleInput {
  contractId: string;
  count: number;
  frequency: Frequency;
  startDate: string;
  /** Extra markup in percent on the remaining balance, e.g. "5". "0" for none. */
  extraMarkupRate: string;
  reason: string;
}

export interface RescheduleResult {
  amendmentId: string;
  balanceCents: Cents;
  extraMarkupCents: Cents;
  newBalanceCents: Cents;
  installmentsCreated: number;
}

const MAX_INSTALLMENTS = 120;
const RATE_RE = /^\d+(\.\d{1,4})?$/;
const ZERO = BigInt(0);

export interface ReschedulePreview {
  balanceCents: Cents;
  extraMarkupCents: Cents;
  newBalanceCents: Cents;
  installments: { seq: number; dueDate: string; amountCents: Cents }[];
}

/** Read-only preview of a reschedule, the same math as rescheduleContract. Nothing is written. */
export async function previewReschedule(
  ctx: Ctx,
  input: Omit<RescheduleInput, 'reason'>,
): Promise<Result<ReschedulePreview>> {
  const perm = requirePerm(ctx, 'credit_sales.contract.read');
  if (!perm.ok) return perm;
  if (!Number.isInteger(input.count) || input.count < 1 || input.count > MAX_INSTALLMENTS) {
    return err('VALIDATION', `count must be between 1 and ${MAX_INSTALLMENTS}`, { field: 'count' });
  }
  if (!isIsoDate(input.startDate)) return err('VALIDATION', 'startDate must be a YYYY-MM-DD date', { field: 'startDate' });
  if (!RATE_RE.test(input.extraMarkupRate)) return err('VALIDATION', 'extraMarkupRate must be a percent', { field: 'extraMarkupRate' });
  const [contract] = await ctx.tx
    .select({ id: creditContracts.id, state: creditContracts.state })
    .from(creditContracts)
    .where(and(eq(creditContracts.id, input.contractId), eq(creditContracts.companyId, ctx.companyId)));
  if (!contract) return err('NOT_FOUND', 'CONTRACT_NOT_FOUND');
  if (contract.state !== 'active') return err('STATE', 'Only active contracts can be rescheduled');
  const rows = await loadLiveInstallments(ctx, contract.id);
  const balance = rows.reduce((sum, r) => (r.paidCents >= r.amountCents ? sum : sum + (r.amountCents - r.paidCents)), ZERO);
  if (balance <= ZERO) return err('STATE', 'Nothing left to reschedule');
  const math = rescheduleBalance(balance, input.extraMarkupRate);
  const schedule = buildSchedule({
    financedCents: math.newBalanceCents,
    count: input.count,
    frequency: input.frequency,
    firstDueDate: input.startDate,
  });
  return ok({
    balanceCents: balance,
    extraMarkupCents: math.extraMarkupCents,
    newBalanceCents: math.newBalanceCents,
    installments: schedule.map((l) => ({ seq: l.seq, dueDate: l.dueDate, amountCents: l.amountCents })),
  });
}

export async function rescheduleContract(ctx: Ctx, input: RescheduleInput): Promise<Result<RescheduleResult>> {
  const perm = requirePerm(ctx, 'credit_sales.contract.write');
  if (!perm.ok) return perm;
  const reason = input.reason.trim();
  if (reason === '') return err('VALIDATION', 'A reason is required', { field: 'reason' });
  if (!Number.isInteger(input.count) || input.count < 1 || input.count > MAX_INSTALLMENTS) {
    return err('VALIDATION', `count must be between 1 and ${MAX_INSTALLMENTS}`, { field: 'count' });
  }
  if (input.frequency !== 'monthly' && input.frequency !== 'weekly') return err('VALIDATION', 'frequency must be monthly or weekly', { field: 'frequency' });
  if (!isIsoDate(input.startDate)) return err('VALIDATION', 'startDate must be a YYYY-MM-DD date', { field: 'startDate' });
  if (!RATE_RE.test(input.extraMarkupRate)) return err('VALIDATION', 'extraMarkupRate must be a percent', { field: 'extraMarkupRate' });

  const loaded = await loadContractForUpdate(ctx, input.contractId);
  if (!loaded.ok) return loaded;
  const contract = loaded.value;
  if (contract.state !== 'active') return err('STATE', 'Only active contracts can be rescheduled');

  const rows = await loadLiveInstallments(ctx, contract.id, true);
  // Fully paid rows stay. Partly paid rows are closed at what was paid, and the open rest joins the balance.
  // Unpaid rows are superseded.
  let balance: Cents = ZERO;
  const closedBefore: { seq: number; amountCents: string; paidCents: string }[] = [];
  const supersededBefore: { seq: number; dueDate: string; amountCents: string }[] = [];
  for (const row of rows) {
    if (row.paidCents >= row.amountCents) continue;
    balance += row.amountCents - row.paidCents;
    if (row.paidCents > ZERO) {
      closedBefore.push({ seq: row.seq, amountCents: row.amountCents.toString(), paidCents: row.paidCents.toString() });
      const keptPenalty = row.penaltyCents < row.paidCents ? row.penaltyCents : row.paidCents;
      await ctx.tx
        .update(creditInstallments)
        .set({ amountCents: row.paidCents, penaltyCents: keptPenalty })
        .where(eq(creditInstallments.id, row.id));
    } else {
      supersededBefore.push({ seq: row.seq, dueDate: row.dueDate, amountCents: row.amountCents.toString() });
      await ctx.tx.update(creditInstallments).set({ supersededAt: new Date() }).where(eq(creditInstallments.id, row.id));
    }
  }
  if (balance <= ZERO) return err('STATE', 'Nothing left to reschedule');

  const math = rescheduleBalance(balance, input.extraMarkupRate);
  const schedule = buildSchedule({
    financedCents: math.newBalanceCents,
    count: input.count,
    frequency: input.frequency,
    firstDueDate: input.startDate,
  });
  if (schedule.some((line) => line.amountCents <= ZERO)) {
    return err('VALIDATION', 'Installment count is larger than the balance in cents', { field: 'count' });
  }

  const [top] = await ctx.tx
    .select({ seq: max(creditInstallments.seq), version: max(creditInstallments.version) })
    .from(creditInstallments)
    .where(eq(creditInstallments.contractId, contract.id));
  const seqBase = top?.seq ?? 0;
  const version = (top?.version ?? 1) + 1;
  await ctx.tx.insert(creditInstallments).values(
    schedule.map((line) => ({
      companyId: ctx.companyId,
      createdBy: ctx.userId,
      contractId: contract.id,
      seq: seqBase + line.seq,
      dueDate: line.dueDate,
      amountCents: line.amountCents,
      paidCents: ZERO,
      version,
    })),
  );

  // Fully paid rows, partly paid rows closed at what was paid, and the new schedule.
  const liveCount = rows.filter((r) => r.paidCents >= r.amountCents).length + closedBefore.length + schedule.length;
  const extra = math.extraMarkupCents;
  await ctx.tx
    .update(creditContracts)
    .set({
      frequency: input.frequency,
      startDate: input.startDate,
      installmentsCount: liveCount,
      markupCents: contract.markupCents + extra,
      totalCents: contract.totalCents + extra,
      financedCents: contract.financedCents + extra,
      updatedAt: new Date(),
    })
    .where(eq(creditContracts.id, contract.id));

  const [amendment] = await ctx.tx
    .insert(creditContractAmendments)
    .values({
      companyId: ctx.companyId,
      createdBy: ctx.userId,
      amendedBy: ctx.userId,
      contractId: contract.id,
      type: 'reschedule',
      reason,
      beforeJson: {
        version: version - 1,
        frequency: contract.frequency,
        startDate: contract.startDate,
        markupCents: contract.markupCents.toString(),
        closedPartial: closedBefore,
        superseded: supersededBefore,
      },
      afterJson: {
        version,
        frequency: input.frequency,
        startDate: input.startDate,
        balanceCents: balance.toString(),
        newBalanceCents: math.newBalanceCents.toString(),
        extraMarkupRate: input.extraMarkupRate,
        extraMarkupCents: extra.toString(),
        markupCents: (contract.markupCents + extra).toString(),
        installments: schedule.map((l) => ({ seq: seqBase + l.seq, dueDate: l.dueDate, amountCents: l.amountCents.toString() })),
      },
    })
    .returning({ id: creditContractAmendments.id });
  if (!amendment) return err('INTERNAL', 'Amendment insert returned no row');

  const note = await postMessage(ctx, {
    entity: 'credit_sales.contract',
    recordId: contract.id,
    body: `Rescheduled to version ${version}: ${schedule.length} instalments, ${reason}`,
    kind: 'system',
  });
  if (!note.ok) return note;

  await audit(ctx, {
    entity: 'credit_sales.contract',
    recordId: contract.id,
    action: 'reschedule',
    before: { version: version - 1, financedCents: contract.financedCents.toString() },
    after: { version, financedCents: (contract.financedCents + extra).toString(), reason },
  });
  if (extra > ZERO) {
    await emit(ctx, {
      name: 'credit_sales.amendment.recorded',
      payload: {
        contractId: contract.id,
        partnerId: contract.partnerId,
        reference: contract.reference,
        amendmentId: amendment.id,
        type: 'reschedule',
        markupDeltaCents: extra.toString(),
      },
    });
  }
  return ok({
    amendmentId: amendment.id,
    balanceCents: balance,
    extraMarkupCents: extra,
    newBalanceCents: math.newBalanceCents,
    installmentsCreated: schedule.length,
  });
}
