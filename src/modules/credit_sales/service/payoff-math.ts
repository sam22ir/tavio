// Pure early-payoff math. No DB. ⚠ Rebate rule needs accountant and legal verification (à vérifier).
import { applyRate, roundHalfUp, sumCents, type Cents } from '@/core/money';

export type RebateRule = 'none' | 'proportional';

export interface PayoffInstallment {
  dueDate: string;          // YYYY-MM-DD
  /** Scheduled principal + markup part, without late penalties. */
  scheduledCents: Cents;
  /** Late penalty included in the installment amount. */
  penaltyCents: Cents;
  paidCents: Cents;
}

export interface PayoffInput {
  today: string;
  rebateRule: RebateRule;
  financedCents: Cents;
  markupCents: Cents;
  downPaymentOutstandingCents: Cents;
  /** Non-superseded installments of the contract, all of them (paid ones too). */
  installments: readonly PayoffInstallment[];
}

export interface PayoffQuote {
  openCents: Cents;
  principalRemainingCents: Cents;
  unearnedMarkupCents: Cents;
  rebateCents: Cents;
  downPaymentOutstandingCents: Cents;
  amountDueCents: Cents;
  rebateRule: RebateRule;
}

const ZERO = BigInt(0);

/**
 * Markup embedded in each scheduled installment, pro rata to the scheduled part (floor, last line takes the
 * remainder so the shares sum exactly to markupCents).
 */
export function markupShares(installments: readonly PayoffInstallment[], markupCents: Cents): Cents[] {
  const base = sumCents(installments.map((i) => i.scheduledCents));
  if (base <= ZERO || markupCents <= ZERO) return installments.map(() => ZERO);
  const shares: Cents[] = [];
  let used = ZERO;
  installments.forEach((inst, index) => {
    if (index === installments.length - 1) {
      shares.push(markupCents - used);
      return;
    }
    const share = (inst.scheduledCents * markupCents) / base;
    shares.push(share);
    used += share;
  });
  return shares;
}

/**
 * Early payoff quote. Open amount = scheduled + penalty - paid per installment. Under the proportional rule,
 * the markup of installments not yet due is rebated in proportion to the part still open:
 * rebate_i = markupShare_i * open_i / amount_i (half-up). Overdue installments get no rebate.
 */
export function computePayoff(input: PayoffInput): PayoffQuote {
  const shares = markupShares(input.installments, input.markupCents);
  let openTotal = ZERO;
  let openMarkup = ZERO;
  let futureRebateBasis = ZERO;
  input.installments.forEach((inst, index) => {
    const amount = inst.scheduledCents + inst.penaltyCents;
    const open = amount - inst.paidCents;
    if (open <= ZERO || amount <= ZERO) return;
    openTotal += open;
    const share = shares[index] ?? ZERO;
    openMarkup += roundHalfUp(share * open, amount);
    if (inst.dueDate > input.today) {
      futureRebateBasis += roundHalfUp(share * open, amount);
    }
  });
  const rebateCents = input.rebateRule === 'proportional' ? futureRebateBasis : ZERO;
  const amountDue = openTotal - rebateCents + input.downPaymentOutstandingCents;
  return {
    openCents: openTotal,
    principalRemainingCents: openTotal - openMarkup,
    unearnedMarkupCents: futureRebateBasis,
    rebateCents,
    downPaymentOutstandingCents: input.downPaymentOutstandingCents,
    amountDueCents: amountDue,
    rebateRule: input.rebateRule,
  };
}

export function isRebateRule(value: string): value is RebateRule {
  return value === 'none' || value === 'proportional';
}

/** Re-exported for callers that want the same rounding as the rest of the module. */
export const percentOf = (base: Cents, ratePercent: string): Cents => applyRate(base, ratePercent);
