// Pure Revora Cash rules: money parsing, the split, state guards, remittance checks and balance formulas.
// No database access. Every rule in docs/cash-api-contract.md "Rules" and "Balances" that is arithmetic or a guard lives here.

export const COLLECTION_METHODS = ['cod', 'transfer'] as const;
export type CollectionMethod = (typeof COLLECTION_METHODS)[number];

export const COLLECTION_STATES = [
  'expected',
  'assigned',
  'collected',
  'remitted',
  'received',
  'failed',
  'cancelled',
] as const;
export type CollectionState = (typeof COLLECTION_STATES)[number];

export const PAYOUT_METHODS = ['cash', 'bank'] as const;
export type PayoutMethod = (typeof PAYOUT_METHODS)[number];

export type CollectionAction = 'assign' | 'collect' | 'fail' | 'cancel' | 'receive';

/** Error messages the shared fixtures pin (docs/cash-fixtures.json). Services use these exact strings. */
export const MSG = {
  courierMismatch: 'Collection is assigned to another courier',
  eligibleExceeded: "Amount exceeds the dealer's eligible balance",
  cashDeskExceeded: 'Amount exceeds the cash desk balance',
  noShortage: 'This courier owes no shortage to settle',
  settlementExceeded: 'The settlement is larger than the shortage owed',
} as const;

/** Longest accepted money string. 18 digits always fit the bigint column. */
export const MAX_CENTS_DIGITS = 18;
const CENTS_RE = /^(0|[1-9][0-9]{0,17})$/;

/** Parses a decimal string of integer cents (no sign, no separators, no leading zeros). Null when malformed. */
export function parseCents(raw: unknown): bigint | null {
  if (typeof raw !== 'string') return null;
  if (!CENTS_RE.test(raw)) return null;
  return BigInt(raw);
}

/** Round-half-up of amount * bps / 10000 for non-negative integers, in BigInt. */
export function roundHalfUp(amount: bigint, bps: number): bigint {
  if (amount < 0n) throw new Error('roundHalfUp: negative amount');
  if (!Number.isInteger(bps) || bps < 0 || bps > 10000) throw new Error('roundHalfUp: bps out of range');
  return (amount * BigInt(bps) + 5000n) / 10000n;
}

export interface SplitAmounts {
  commissionCents: bigint;
  payableCents: bigint;
}

/**
 * Splits a received or collected amount between Revora (commission) and the dealer (payable).
 * commission = round_half_up(amount * bps / 10000); payable = amount - commission, so the two always sum to amount.
 */
export function splitAmount(amount: bigint, bps: number): SplitAmounts {
  const commissionCents = roundHalfUp(amount, bps);
  const payableCents = amount - commissionCents;
  return { commissionCents, payableCents };
}

/** Throws when a split does not add back to the amount. Asserted at every split write. */
export function assertSplitSums(amount: bigint, split: SplitAmounts): void {
  if (split.commissionCents < 0n || split.payableCents < 0n) throw new Error('split: negative part');
  if (split.commissionCents + split.payableCents !== amount) throw new Error('split: parts do not sum to amount');
}

/** Remittance discrepancy: declared minus counted. Positive = the courier is short. */
export function discrepancy(declared: bigint, counted: bigint): bigint {
  return declared - counted;
}

export type GuardResult = { ok: true } | { ok: false; code: 'STATE' | 'VALIDATION'; message: string };

/**
 * Whether a collection action may run from a state. Wrong method is refused with the same STATE code.
 * Cancel accepts either method (expected or assigned only).
 */
export function collectionActionAllowed(
  action: CollectionAction,
  method: CollectionMethod,
  state: CollectionState,
): GuardResult {
  const rule: Record<CollectionAction, { method: CollectionMethod | null; states: readonly CollectionState[] }> = {
    assign: { method: 'cod', states: ['expected', 'assigned'] },
    collect: { method: 'cod', states: ['assigned'] },
    fail: { method: 'cod', states: ['assigned'] },
    cancel: { method: null, states: ['expected', 'assigned'] },
    receive: { method: 'transfer', states: ['expected'] },
  };
  const r = rule[action];
  if (r.method !== null && r.method !== method) {
    return { ok: false, code: 'STATE', message: `Cannot ${action} a ${method} collection` };
  }
  if (!r.states.includes(state)) {
    return { ok: false, code: 'STATE', message: `Cannot ${action} a collection in state ${state}` };
  }
  return { ok: true };
}

export interface RemittanceInput {
  courierId: string;
  confirmedBy: string;
  countedCents: bigint;
  declaredCents: bigint;
  collectionCount: number;
  discrepancyNote: string | null;
}

/**
 * Remittance rules that do not need the database. Returns the first violation, or ok.
 * - the confirmer must not be the courier (FORBIDDEN)
 * - a settlement (empty list) needs counted above zero (VALIDATION); a zero hand-over with a list is allowed
 * - a note is required when counted differs from declared, and always for an empty-list settlement (VALIDATION)
 */
export function remittanceViolation(input: RemittanceInput): GuardResult | { ok: false; code: 'FORBIDDEN'; message: string } {
  if (input.confirmedBy === input.courierId) {
    return { ok: false, code: 'FORBIDDEN', message: 'The confirmer cannot be the courier' };
  }
  const settlement = input.collectionCount === 0;
  // A zero count is a valid hand-over (the courier paid nothing) but a zero settlement is meaningless.
  if (settlement && input.countedCents <= 0n) {
    return { ok: false, code: 'VALIDATION', message: 'A settlement needs a counted amount above zero' };
  }
  const differs = input.countedCents !== input.declaredCents;
  if ((settlement || differs) && !input.discrepancyNote) {
    return {
      ok: false,
      code: 'VALIDATION',
      message: settlement
        ? 'discrepancyNote is required for a settlement'
        : 'discrepancyNote is required when counted differs from declared',
    };
  }
  return { ok: true };
}

/**
 * A settlement (remittance with no collections) pays back a shortage. `owed` is the net sum of the courier's remittance
 * discrepancies (positive = short). It must be positive, and the settlement may not exceed it.
 */
export function settlementViolation(owed: bigint, counted: bigint): { ok: true } | { ok: false; code: 'EXCEEDS_BALANCE'; message: string } {
  if (owed <= 0n) return { ok: false, code: 'EXCEEDS_BALANCE', message: MSG.noShortage };
  if (counted > owed) return { ok: false, code: 'EXCEEDS_BALANCE', message: MSG.settlementExceeded };
  return { ok: true };
}

/** Custody = money the courier owes = collected and not yet remitted, plus the net shortage on the courier's remittances. */
export function courierCustody(collectedNotRemitted: bigint, remittanceDiscrepancySum: bigint): bigint {
  return collectedNotRemitted + remittanceDiscrepancySum;
}

/** Cash desk = counted at remittance - posted deposits - posted cash payouts. */
export function cashDeskBalance(countedSum: bigint, postedDeposits: bigint, postedCashPayouts: bigint): bigint {
  return countedSum - postedDeposits - postedCashPayouts;
}

/** Bank (informational) = received transfers + posted deposits - posted bank payouts. */
export function bankBalance(receivedTransfers: bigint, postedDeposits: bigint, postedBankPayouts: bigint): bigint {
  return receivedTransfers + postedDeposits - postedBankPayouts;
}

export interface DealerSums {
  /** Sum of payable_cents over splits whose collection is not cancelled or failed. */
  accrued: bigint;
  /** Sum of payable_cents over splits whose collection is remitted or received, before payouts. */
  payableOnSettled: bigint;
  /** Sum of posted payouts. */
  paid: bigint;
}

export interface DealerBalances {
  accruedCents: bigint;
  eligibleCents: bigint;
  paidCents: bigint;
  balanceCents: bigint;
}

/** eligible = settled payable - posted payouts. balance = accrued - paid. */
export function dealerBalances(sums: DealerSums): DealerBalances {
  return {
    accruedCents: sums.accrued,
    eligibleCents: sums.payableOnSettled - sums.paid,
    paidCents: sums.paid,
    balanceCents: sums.accrued - sums.paid,
  };
}

/** Cents to a decimal string for JSON. */
export function centsToString(value: bigint): string {
  return value.toString();
}

/** Calendar date (YYYY-MM-DD, UTC) of a timestamp, for statement rows. */
export function utcDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}
