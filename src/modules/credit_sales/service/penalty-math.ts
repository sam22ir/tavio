// Pure late-penalty math. No DB. ⚠ Penalty rule needs accountant and legal verification (à vérifier).
import { roundHalfUp, type Cents } from '@/core/money';

/** Penalty accrues for at most this many days per monthly charge. */
export const PENALTY_MAX_DAYS = 30;

const ZERO = BigInt(0);
const RATE_SCALE = 10_000n; // rate is stored with up to 4 decimals

/** "2.5" becomes 25000n (percent x 10^4). Null for an invalid rate. */
export function parseRateScaled(rate: string): bigint | null {
  const m = /^(\d+)(?:\.(\d{1,4}))?$/.exec(rate.trim());
  if (!m) return null;
  const whole = m[1] ?? '0';
  const frac = (m[2] ?? '').padEnd(4, '0');
  return BigInt(whole) * RATE_SCALE + BigInt(frac);
}

/**
 * Penalty for one charge: open x monthly rate x min(daysLate, 30) / 30, half-up to the centime.
 * Monthly rate is a percent, so divide by 100 once more (rateScaled / 10^4 / 100).
 */
export function latePenaltyCents(input: { openCents: Cents; ratePercent: string; daysLate: number }): Cents {
  const rate = parseRateScaled(input.ratePercent);
  if (rate === null || rate <= ZERO || input.openCents <= ZERO || input.daysLate <= 0) return ZERO;
  const days = BigInt(Math.min(Math.floor(input.daysLate), PENALTY_MAX_DAYS));
  // open * (rate / 10^4) / 100 * days / 30  =  open * rate * days / (10^6 * 30)
  return roundHalfUp(input.openCents * rate * days, 1_000_000n * BigInt(PENALTY_MAX_DAYS));
}

/** True when this installment has not been charged a penalty in the month of `today` (YYYY-MM-DD). */
export function penaltyDue(lastPenaltyMonth: string | null, today: string): boolean {
  return lastPenaltyMonth !== today.slice(0, 7);
}
