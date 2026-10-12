// Early payoff (remboursement anticipé). Records the cash through recordPayment, closes the open installments
// and moves the contract to 'settled'. The rebate is booked by the accounting handler from the amendment event.
// ⚠ Rebate rule needs accountant and legal verification (à vérifier).
import { and, eq } from 'drizzle-orm';
import { audit } from '@/core/audit';
import type { Ctx } from '@/core/ctx';
import { emit } from '@/core/events';
import { formatDzd, type Cents } from '@/core/money';
import { requirePerm } from '@/core/perms';
import { err, ok, type Result } from '@/core/result';
import { postMessage } from '@/modules/chatter/service';
import { creditContractAmendments, creditContracts, creditInstallments, type CreditContract } from '../schema';
import { loadContractSettings } from './clauses';
import { loadLiveInstallments } from './live-installments';
import { computePayoff, type PayoffQuote } from './payoff-math';
import { recordPayment, type PaymentMethod } from './payments';
import { loadContractForUpdate } from './contracts';
import { transitionContract } from './transitions';

const ENTITY = 'credit_sales.contract';
const ZERO = BigInt(0);

function todayInAlgiers(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Algiers', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

async function quoteFor(ctx: Ctx, contract: CreditContract): Promise<PayoffQuote> {
  const settings = await loadContractSettings(ctx);
  const rows = await loadLiveInstallments(ctx, contract.id);
  const downOutstanding = contract.downPaymentCents - contract.downPaymentPaidCents;
  return computePayoff({
    today: todayInAlgiers(),
    rebateRule: settings.rebateRule ?? 'proportional',
    financedCents: contract.financedCents,
    markupCents: contract.markupCents,
    downPaymentOutstandingCents: downOutstanding > ZERO ? downOutstanding : ZERO,
    installments: rows.map((r) => ({
      dueDate: r.dueDate,
      scheduledCents: r.amountCents - r.penaltyCents,
      penaltyCents: r.penaltyCents,
      paidCents: r.paidCents,
    })),
  });
}

/** Read-only quote: amount to pay today and the rebate. */
export async function previewPayoff(ctx: Ctx, contractId: string): Promise<Result<PayoffQuote>> {
  const perm = requirePerm(ctx, 'credit_sales.contract.read');
  if (!perm.ok) return perm;
  const [contract] = await ctx.tx
    .select()
    .from(creditContracts)
    .where(and(eq(creditContracts.id, contractId), eq(creditContracts.companyId, ctx.companyId)));
  if (!contract) return err('NOT_FOUND', 'CONTRACT_NOT_FOUND');
  if (contract.state !== 'active') return err('STATE', 'CONTRACT_NOT_ACTIVE');
  return ok(await quoteFor(ctx, contract));
}

export interface SettleEarlyInput {
  contractId: string;
  method: PaymentMethod;
  reference?: string;
  receivedAt?: string;
  chequeDueDate?: string;
  chequeNumber?: string;
  reason?: string;
}

export interface SettleEarlyResult {
  paymentId: string;
  receiptNumber: string;
  amendmentId: string;
  amountPaidCents: Cents;
  rebateCents: Cents;
}

export async function settleEarly(ctx: Ctx, input: SettleEarlyInput): Promise<Result<SettleEarlyResult>> {
  const perm = requirePerm(ctx, 'credit_sales.payment.write');
  if (!perm.ok) return perm;
  const loaded = await loadContractForUpdate(ctx, input.contractId);
  if (!loaded.ok) return loaded;
  const contract = loaded.value;
  if (contract.state !== 'active') return err('STATE', 'CONTRACT_NOT_ACTIVE');

  const quote = await quoteFor(ctx, contract);
  if (quote.downPaymentOutstandingCents > ZERO) return err('STATE', 'DOWN_PAYMENT_OUTSTANDING');
  if (quote.amountDueCents <= ZERO) return err('VALIDATION', 'NOTHING_TO_PAY');

  const paid = await recordPayment(ctx, {
    contractId: contract.id,
    amountCents: quote.amountDueCents,
    method: input.method,
    receivedAt: input.receivedAt,
    reference: input.reference,
    chequeDueDate: input.chequeDueDate,
    chequeNumber: input.chequeNumber,
  });
  if (!paid.ok) return paid;

  // The rebate covers the rest of each open installment, so close them all.
  const rows = await loadLiveInstallments(ctx, contract.id, true);
  const now = new Date();
  for (const row of rows) {
    if (row.paidCents >= row.amountCents) continue;
    await ctx.tx
      .update(creditInstallments)
      .set({ paidCents: row.amountCents, lastPaidAt: now })
      .where(eq(creditInstallments.id, row.id));
  }

  const reason = input.reason?.trim() || 'Early payoff';
  const [amendment] = await ctx.tx
    .insert(creditContractAmendments)
    .values({
      companyId: ctx.companyId,
      createdBy: ctx.userId,
      amendedBy: ctx.userId,
      contractId: contract.id,
      type: 'payoff',
      reason,
      beforeJson: { state: 'active', openCents: quote.openCents.toString(), financedCents: contract.financedCents.toString() },
      afterJson: {
        state: 'settled',
        paymentId: paid.value.paymentId,
        amountPaidCents: quote.amountDueCents.toString(),
        rebateCents: quote.rebateCents.toString(),
        rebateRule: quote.rebateRule,
      },
    })
    .returning({ id: creditContractAmendments.id });
  if (!amendment) return err('INTERNAL', 'Amendment insert returned no row');

  // recordPayment may already have set 'completed' (no rebate, all paid). Settled replaces it either way.
  const moved = await transitionContract(ctx, { ...contract, state: 'active' }, 'settled', {
    action: 'payoff',
    set: { completedAt: now },
    auditAfter: { amountPaidCents: quote.amountDueCents.toString(), rebateCents: quote.rebateCents.toString() },
  });
  if (!moved.ok) return moved;

  await audit(ctx, {
    entity: 'credit_sales.amendment',
    recordId: amendment.id,
    action: 'payoff',
    after: { contractId: contract.id, rebateCents: quote.rebateCents.toString() },
  });
  await emit(ctx, {
    name: 'credit_sales.amendment.recorded',
    payload: {
      contractId: contract.id,
      partnerId: contract.partnerId,
      reference: contract.reference,
      amendmentId: amendment.id,
      type: 'payoff',
      markupDeltaCents: (-quote.rebateCents).toString(),
    },
  });
  const posted = await postMessage(ctx, {
    entity: ENTITY,
    recordId: contract.id,
    body: `Early payoff: ${formatDzd(quote.amountDueCents, 'en')} paid, rebate ${formatDzd(quote.rebateCents, 'en')}`,
    kind: 'system',
  });
  if (!posted.ok) return posted;

  return ok({
    paymentId: paid.value.paymentId,
    receiptNumber: paid.value.receiptNumber,
    amendmentId: amendment.id,
    amountPaidCents: quote.amountDueCents,
    rebateCents: quote.rebateCents,
  });
}
