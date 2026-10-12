import { describe, expect, it } from 'vitest';
import {
  cashDifference,
  changeDue,
  expectedCash,
  formatMilli,
  isReturnQuantityAllowed,
  lineAmounts,
  orderTotals,
  parseMilli,
  parseQuantityMilli,
  returnableMilli,
} from '../service/totals';

describe('parseQuantityMilli', () => {
  it.each([
    ['2', BigInt(2000)],
    ['1.5', BigInt(1500)],
    ['0.250', BigInt(250)],
  ])('parses %s', (input, expected) => {
    expect(parseQuantityMilli(input)).toBe(expected);
  });

  it.each(['0', '0.000', '', '-1', '1.2345', 'abc', '1,5'])('rejects %s', (input) => {
    expect(parseQuantityMilli(input)).toBeNull();
  });
});

describe('lineAmounts', () => {
  it('computes subtotal and tax with half-up rounding to the centime', () => {
    // 1000 cents x 1 unit at 19% = 1190
    expect(lineAmounts({ unitPriceCents: BigInt(100000), quantityMilli: BigInt(1000), taxRate: '19' })).toEqual({
      subtotalCents: BigInt(100000),
      taxCents: BigInt(19000),
    });
  });

  it('rounds the subtotal of a fractional quantity half-up', () => {
    // 3 cents x 0.500 units = 1.5 cents -> 2 cents
    expect(lineAmounts({ unitPriceCents: BigInt(3), quantityMilli: BigInt(500), taxRate: '0' })).toEqual({
      subtotalCents: BigInt(2),
      taxCents: BigInt(0),
    });
  });

  it('handles zero-tax lines and zero price', () => {
    expect(lineAmounts({ unitPriceCents: BigInt(0), quantityMilli: BigInt(1000), taxRate: '19' })).toEqual({
      subtotalCents: BigInt(0),
      taxCents: BigInt(0),
    });
  });
});

describe('orderTotals', () => {
  it('sums lines and adds untaxed and tax into the total', () => {
    const totals = orderTotals([
      { subtotalCents: BigInt(1000), taxCents: BigInt(190) },
      { subtotalCents: BigInt(250), taxCents: BigInt(0) },
    ]);
    expect(totals).toEqual({ untaxedCents: BigInt(1250), taxCents: BigInt(190), totalCents: BigInt(1440) });
  });

  it('returns zeros for an empty order', () => {
    expect(orderTotals([])).toEqual({ untaxedCents: BigInt(0), taxCents: BigInt(0), totalCents: BigInt(0) });
  });
});

describe('expectedCash and changeDue', () => {
  it('expected cash is the opening float plus cash sales', () => {
    expect(expectedCash(BigInt(5000), BigInt(12000))).toBe(BigInt(17000));
  });

  it('subtracts cash refunds and adds the net of cash in and cash out', () => {
    // 5000 float + 12000 cash sales - 2000 cash refunds + (3000 in - 1000 out)
    expect(expectedCash(BigInt(5000), BigInt(12000), BigInt(2000), BigInt(2000))).toBe(BigInt(17000));
  });

  it('a cash-out larger than the sales gives a negative movement effect', () => {
    expect(expectedCash(BigInt(0), BigInt(0), BigInt(0), BigInt(-500))).toBe(BigInt(-500));
  });

  it('cash difference is counted minus expected: negative is a shortage', () => {
    expect(cashDifference(BigInt(16000), BigInt(17000))).toBe(BigInt(-1000));
    expect(cashDifference(BigInt(17000), BigInt(17000))).toBe(BigInt(0));
    expect(cashDifference(BigInt(17500), BigInt(17000))).toBe(BigInt(500));
  });

  it('change is tender minus total, and null when under-tendered', () => {
    expect(changeDue(BigInt(1440), BigInt(2000))).toBe(BigInt(560));
    expect(changeDue(BigInt(1440), BigInt(1440))).toBe(BigInt(0));
    expect(changeDue(BigInt(1440), BigInt(1439))).toBeNull();
  });
});

describe('line discount', () => {
  it('applies a percent discount to the subtotal before tax', () => {
    // 1000.00 x 1 at 10% off = 900.00, then 19% tax = 171.00
    expect(lineAmounts({ unitPriceCents: BigInt(100000), quantityMilli: BigInt(1000), taxRate: '19', discountPercent: '10' })).toEqual({
      subtotalCents: BigInt(90000),
      taxCents: BigInt(17100),
    });
  });

  it('treats an empty discount as zero', () => {
    expect(lineAmounts({ unitPriceCents: BigInt(100), quantityMilli: BigInt(1000), taxRate: '0', discountPercent: '' })?.subtotalCents).toBe(BigInt(100));
  });

  it('rejects a discount above 100 or not a number', () => {
    expect(lineAmounts({ unitPriceCents: BigInt(100), quantityMilli: BigInt(1000), taxRate: '0', discountPercent: '101' })).toBeNull();
    expect(lineAmounts({ unitPriceCents: BigInt(100), quantityMilli: BigInt(1000), taxRate: '0', discountPercent: 'abc' })).toBeNull();
  });
});

describe('returnable quantity', () => {
  it('is sold minus already returned', () => {
    expect(returnableMilli(BigInt(2000), BigInt(1000))).toBe(BigInt(1000));
    expect(returnableMilli(BigInt(2000), BigInt(0))).toBe(BigInt(2000));
  });

  it('never goes below zero', () => {
    expect(returnableMilli(BigInt(1000), BigInt(1000))).toBe(BigInt(0));
  });

  it('allows a request up to what is returnable, and refuses more or zero', () => {
    expect(isReturnQuantityAllowed(BigInt(1000), BigInt(1000))).toBe(true);
    expect(isReturnQuantityAllowed(BigInt(1001), BigInt(1000))).toBe(false);
    expect(isReturnQuantityAllowed(BigInt(0), BigInt(1000))).toBe(false);
    expect(isReturnQuantityAllowed(BigInt(500), BigInt(0))).toBe(false);
  });

  it('parses zero for stored returned quantities, and formats thousandths', () => {
    expect(parseMilli('0')).toBe(BigInt(0));
    expect(parseQuantityMilli('0')).toBeNull();
    expect(formatMilli(BigInt(1500))).toBe('1.5');
    expect(formatMilli(BigInt(2000))).toBe('2');
    expect(formatMilli(BigInt(250))).toBe('0.25');
  });
});
