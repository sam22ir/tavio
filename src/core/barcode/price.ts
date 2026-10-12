import type { Cents } from '@/core/money';

/**
 * Price tax included, in centimes, from a tax-excluded price and a rate in percent ("19.00").
 * Rounds half up at the centime. Pure.
 */
export function priceTtcCents(saleCents: Cents, ratePercent: string | null): Cents {
  const rate = ratePercent ? Math.round(Number(ratePercent) * 100) : 0; // basis points
  if (!Number.isFinite(rate) || rate < 0) return saleCents;
  const numerator = saleCents * BigInt(10000 + rate) + 5000n;
  return numerator / 10000n;
}
