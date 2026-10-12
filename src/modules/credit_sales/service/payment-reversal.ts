// Payment correction: cancels a posted client payment. Allocations are reversed, the receipt number is kept and
// marked voided, and the accounting entry is reversed by the accounting handler. A reason is required.
import { and, eq, inArray } from 'drizzle-orm';
import { audit } from '@/core/audit';
import type { Ctx } from '@/core/ctx';
import { emit } from '@/core/events';
import { requirePerm } from '@/core/perms';
import { err, ok, type Result } from '@/core/result';
import { postMessage } from '@/modules/chatter/service';
import {
  creditContractAmendments,
  creditContracts,
  creditInstallments,
  creditPaymentAllocations,
  creditPayments,
  creditReceipts,
} from '../schema';
import { planPaymentReversal } from './reversal-math';

export interface ReversePaymentResult {
  paymentId: string;
  amountCents: bigint;
  amendmentId: string;
}

export async function reversePayment(ctx: Ctx, paymentId: string, reason: string): Promise<Result<ReversePaymentResult>> {
  const perm = requirePerm(ctx, 'credit_sales.payment.delete');
  if (!perm.ok) return perm;
  const why = reason.trim();
  if (why === '') return err('VALIDATION', 'A reason is required to cancel a payment', { field: 'reason' });

  const [payment] = await ctx.tx
    .select()
    .from(creditPayments)
    .where(and(eq(creditPayments.id, paymentId), eq(creditPayments.companyId, ctx.companyId)))
    .for('update');
  if (!payment) return err('NOT_FOUND', 'PAYMENT_NOT_FOUND');
  if (payment.state !== 'posted') return err('STATE', 'PAYMENT_ALREADY_REVERSED');
  if (payment.kind !== 'payment') return err('STATE', 'REFUND_NOT_REVERSIBLE');

  const allocations = await ctx.tx
    .select()
    .from(creditPaymentAllocations)
    .where(and(eq(creditPaymentAllocations.companyId, ctx.companyId), eq(creditPaymentAllocations.paymentId, paymentId)));
  const contractIds = [...new Set(allocations.map((a) => a.contractId ?? '').filter((x) => x !== ''))];
  const installmentIds = allocations.map((a) => a.installmentId).filter((x): x is string => x !== null);
  // Contract from a down payment, or from any installment of this payment.
  const contractRows = contractIds.length > 0
    ? await ctx.tx.select().from(creditContracts).where(and(eq(creditContracts.companyId, ctx.companyId), inArray(creditContracts.id, contractIds))).for('update')
    : [];
  const installmentRows = installmentIds.length > 0
    ? await ctx.tx.select().from(creditInstallments).where(and(eq(creditInstallments.companyId, ctx.companyId), inArray(creditInstallments.id, installmentIds))).for('update')
    : [];
  const contractId = contractRows[0]?.id ?? installmentRows[0]?.contractId;
  if (!contractId) return err('CONFLICT', 'PAYMENT_HAS_NO_CONTRACT');
  const contract = contractRows.find((c) => c.id === contractId)
    ?? (await ctx.tx.select().from(creditContracts).where(eq(creditContracts.id, contractId)).for('update'))[0];
  if (!contract) return err('NOT_FOUND', 'CONTRACT_NOT_FOUND');
  if (contract.state !== 'active' && contract.state !== 'completed') {
    return err('STATE', 'PAYMENT_NOT_REVERSIBLE_FOR_CONTRACT_STATE');
  }

  const paidByInstallment = new Map(installmentRows.map((r) => [r.id, r.paidCents] as const));
  const plan = planPaymentReversal(
    allocations.map((a) => ({ installmentId: a.installmentId, contractId: a.contractId, amountCents: a.amountCents })),
    paidByInstallment,
    contract.downPaymentPaidCents,
  );
  if (!plan.ok) return plan;

  for (const [installmentId, decrement] of plan.value.installmentDecrements) {
    const row = installmentRows.find((r) => r.id === installmentId);
    if (!row) return err('INTERNAL', 'Installment vanished during reversal');
    await ctx.tx
      .update(creditInstallments)
      .set({ paidCents: row.paidCents - decrement })
      .where(eq(creditInstallments.id, installmentId));
  }
  if (plan.value.downPaymentDecrementCents > BigInt(0)) {
    await ctx.tx
      .update(creditContracts)
      .set({ downPaymentPaidCents: contract.downPaymentPaidCents - plan.value.downPaymentDecrementCents })
      .where(eq(creditContracts.id, contract.id));
  }
  // A completed contract with money taken back is open again.
  if (contract.state === 'completed') {
    await ctx.tx
      .update(creditContracts)
      .set({ state: 'active', completedAt: null, updatedAt: new Date() })
      .where(eq(creditContracts.id, contract.id));
    await audit(ctx, {
      entity: 'credit_sales.contract',
      recordId: contract.id,
      action: 'reopen',
      before: { state: 'completed' },
      after: { state: 'active' },
    });
  }

  await ctx.tx
    .update(creditPayments)
    .set({ state: 'reversed', note: why, updatedAt: new Date() })
    .where(eq(creditPayments.id, paymentId));
  await ctx.tx
    .update(creditReceipts)
    .set({ state: 'voided', voidedAt: new Date(), voidReason: why, updatedAt: new Date() })
    .where(eq(creditReceipts.paymentId, paymentId));

  const [amendment] = await ctx.tx
    .insert(creditContractAmendments)
    .values({
      companyId: ctx.companyId,
      createdBy: ctx.userId,
      amendedBy: ctx.userId,
      contractId: contract.id,
      type: 'correction',
      reason: why,
      beforeJson: { paymentId, state: 'posted', amountCents: payment.amountCents.toString(), method: payment.method },
      afterJson: { paymentId, state: 'reversed', allocations: allocations.length },
    })
    .returning({ id: creditContractAmendments.id });
  if (!amendment) return err('INTERNAL', 'Amendment insert returned no row');

  await audit(ctx, {
    entity: 'credit_sales.payment',
    recordId: paymentId,
    action: 'reverse',
    before: { state: 'posted' },
    after: { state: 'reversed', reason: why, amountCents: payment.amountCents.toString() },
  });
  await emit(ctx, {
    name: 'credit_sales.payment.reversed',
    payload: {
      paymentId,
      contractId: contract.id,
      partnerId: contract.partnerId,
      amountCents: payment.amountCents.toString(),
      reference: payment.reference,
    },
  });
  const posted = await postMessage(ctx, {
    entity: 'credit_sales.contract',
    recordId: contract.id,
    body: `Payment ${payment.reference} cancelled: ${why}`,
    kind: 'system',
  });
  if (!posted.ok) return posted;
  return ok({ paymentId, amountCents: payment.amountCents, amendmentId: amendment.id });
}
