// Pure POS arithmetic. No I/O, no floats: quantities are thousandths (bigint), money is cents (bigint).
import { applyRate, lineSubtotal, parseDiscountRate, sumCents, type Cents } from '@/core/money';

const THOUSAND = BigInt(1000);
const ZERO = BigInt(0);

/** Formats thousandths as a decimal string with up to 3 places ("1500" -> "1.500", "2000" -> "2"). */
export function formatMilli(milli: bigint): string {
  const whole = milli / THOUSAND;
  const frac = (milli % THOUSAND).toString().padStart(3, '0').replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : whole.toString();
}

/** Parses a quantity string ("2", "1.5", "0.250") into thousandths, zero allowed. Null when invalid. */
export function parseMilli(input: string): bigint | null {
  const match = /^(\d+)(?:\.(\d{1,3}))?$/.exec(input.trim());
  if (!match) return null;
  return BigInt(match[1] as string) * THOUSAND + BigInt((match[2] ?? '').padEnd(3, '0') || '0');
}

/** Parses a positive quantity string into thousandths. Returns null when invalid or zero. */
export function parseQuantityMilli(input: string): bigint | null {
  const milli = parseMilli(input);
  return milli !== null && milli > ZERO ? milli : null;
}

export interface PosLineInput {
  unitPriceCents: Cents;
  quantityMilli: bigint;
  taxRate: string;            // percent, e.g. "19" or "19.0000"
  discountPercent?: string;   // percent 0..100, e.g. "5"; omitted or empty means no discount
}

export interface PosLineAmounts {
  subtotalCents: Cents;
  taxCents: Cents;
}

/**
 * Line subtotal = qty * unit price * (1 - discount), rounded half-up to the centime (core/money lineSubtotal),
 * then tax = applyRate(subtotal, rate). Returns null when the discount is outside 0..100.
 */
export function lineAmounts(line: PosLineInput): PosLineAmounts | null {
  const discount = parseDiscountRate(line.discountPercent ?? '');
  if (discount === null) return null;
  const subtotalCents = lineSubtotal(line.quantityMilli, line.unitPriceCents, discount);
  return { subtotalCents, taxCents: applyRate(subtotalCents, line.taxRate) };
}

export interface PosTotals {
  untaxedCents: Cents;
  taxCents: Cents;
  totalCents: Cents;
}

export function orderTotals(lines: readonly PosLineAmounts[]): PosTotals {
  const untaxedCents = sumCents(lines.map((l) => l.subtotalCents));
  const taxCents = sumCents(lines.map((l) => l.taxCents));
  return { untaxedCents, taxCents, totalCents: untaxedCents + taxCents };
}

/**
 * Expected cash in drawer = opening float + cash sales - cash refunds + net cash movements (in minus out).
 * Card refunds do not touch the drawer, so the caller passes cash refunds only.
 */
export function expectedCash(
  openingCents: Cents,
  cashSalesCents: Cents,
  cashRefundsCents: Cents = ZERO,
  movementsNetCents: Cents = ZERO,
): Cents {
  return openingCents + cashSalesCents - cashRefundsCents + movementsNetCents;
}

/** True when a thousandths quantity is above zero. */
export function isPositive(milli: bigint): boolean {
  return milli > ZERO;
}

/** Quantity still returnable on a sale line: sold minus already returned, never negative. Thousandths. */
export function returnableMilli(soldMilli: bigint, returnedMilli: bigint): bigint {
  const left = soldMilli - returnedMilli;
  return left > ZERO ? left : ZERO;
}

/** A return request line is valid when it is positive and does not exceed what is still returnable. */
export function isReturnQuantityAllowed(requestedMilli: bigint, returnableNowMilli: bigint): boolean {
  return requestedMilli > ZERO && requestedMilli <= returnableNowMilli;
}

/** Counted minus expected cash. Positive is a surplus, negative a shortage. */
export function cashDifference(countedCents: Cents, expectedCents: Cents): Cents {
  return countedCents - expectedCents;
}

/** Change due for a cash payment, or null when the tender does not cover the total. */
export function changeDue(totalCents: Cents, tenderedCents: Cents): Cents | null {
  return tenderedCents >= totalCents ? tenderedCents - totalCents : null;
}
