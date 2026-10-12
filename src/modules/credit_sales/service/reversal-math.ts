// Pure payment-reversal planning. No DB. Works out what each installment and the down payment lose.
import { err, ok, type Result } from '@/core/result';
import type { Cents } from '@/core/money';

export interface ReversalAllocation {
  installmentId: string | null;
  contractId: string | null;
  amountCents: Cents;
}

export interface ReversalPlan {
  installmentDecrements: Map<string, Cents>;
  downPaymentDecrementCents: Cents;
  totalCents: Cents;
}

const ZERO = BigInt(0);

/**
 * Sums the allocations of one payment per installment and per contract (down payment). Fails when a reversal
 * would take an installment below zero paid, which means the data is already inconsistent.
 */
export function planPaymentReversal(
  allocations: readonly ReversalAllocation[],
  paidByInstallment: ReadonlyMap<string, Cents>,
  downPaymentPaidCents: Cents,
): Result<ReversalPlan> {
  const installmentDecrements = new Map<string, Cents>();
  let downPaymentDecrementCents = ZERO;
  let totalCents = ZERO;
  for (const a of allocations) {
    if (a.amountCents <= ZERO) return err('VALIDATION', 'ALLOCATION_NOT_POSITIVE');
    totalCents += a.amountCents;
    if (a.installmentId) {
      installmentDecrements.set(a.installmentId, (installmentDecrements.get(a.installmentId) ?? ZERO) + a.amountCents);
    } else if (a.contractId) {
      downPaymentDecrementCents += a.amountCents;
    } else {
      return err('VALIDATION', 'ALLOCATION_WITHOUT_TARGET');
    }
  }
  for (const [installmentId, decrement] of installmentDecrements) {
    const paid = paidByInstallment.get(installmentId);
    if (paid === undefined || paid < decrement) return err('CONFLICT', 'REVERSAL_EXCEEDS_PAID');
  }
  if (downPaymentDecrementCents > downPaymentPaidCents) return err('CONFLICT', 'REVERSAL_EXCEEDS_DOWN_PAYMENT');
  return ok({ installmentDecrements, downPaymentDecrementCents, totalCents });
}
