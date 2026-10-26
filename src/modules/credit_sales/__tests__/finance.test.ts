import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FINANCE_SETTINGS,
  allowedMonths,
  financeSettingsError,
  parseMarginScaled,
  quoteFinancing,
} from '../service/finance';

// Values pinned to Revora Facilité's src/lib/finance.test.ts (total(), monthly() at 8 % per year).
function quote(cashDa: number, months: number, margin = '8') {
  const r = quoteFinancing(BigInt(cashDa) * BigInt(100), months, margin);
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
}

describe('quoteFinancing (Facilité formula, centimes)', () => {
  it('matches the basket test: 208 000 DA over 36 months gives 257 920 DA total', () => {
    const q = quote(208000, 36);
    expect(q.totalCents).toBe(BigInt(25792000));
    expect(Number(q.totalCents / BigInt(100))).toBe(257920);
  });

  it('monthly is 716 444 centimes (7 164.44 DA), which rounds to Facilité 7 164 DA', () => {
    const q = quote(208000, 36);
    expect(q.monthlyCents).toBe(BigInt(716444));
    expect(Math.round(Number(q.monthlyCents) / 100)).toBe(7164);
  });

  it('matches the catalog "from" price: 112 000 DA over 60 months is 2 613 DA a month', () => {
    const q = quote(112000, 60);
    expect(q.monthlyCents).toBe(BigInt(261333));
    expect(Math.round(Number(q.monthlyCents) / 100)).toBe(2613);
  });

  it('handles durations that are not multiples of 12 without truncating the margin', () => {
    const q = quote(100000, 7);
    expect(q.totalCents).toBe(BigInt(10466667));
    expect(q.monthlyCents).toBe(BigInt(1495238));
  });

  it('accepts fractional margins and returns the margin as given', () => {
    expect(quote(100000, 12, '8.5000').totalCents).toBe(quote(100000, 12, '8.5').totalCents);
    expect(quote(100000, 12, '8.5').marginPercent).toBe('8.5');
  });

  it('rejects zero cash, zero months and bad margins', () => {
    expect(quoteFinancing(BigInt(0), 12, '8').ok).toBe(false);
    expect(quoteFinancing(BigInt(100), 0, '8').ok).toBe(false);
    expect(quoteFinancing(BigInt(100), 12, '8.12345').ok).toBe(false);
  });
});

describe('parseMarginScaled', () => {
  it('scales percent by 10^4 without floats', () => {
    expect(parseMarginScaled('8')).toBe(BigInt(80000));
    expect(parseMarginScaled('0.5')).toBe(BigInt(5000));
    expect(parseMarginScaled('abc')).toBeNull();
  });
});

describe('finance settings', () => {
  it('lists allowed durations from min to max by step', () => {
    expect(allowedMonths(DEFAULT_FINANCE_SETTINGS)).toEqual([12, 24, 36, 48, 60]);
    expect(allowedMonths({ minMonths: 6, maxMonths: 18, stepMonths: 6 })).toEqual([6, 12, 18]);
  });

  it('validates the defaults and rejects inconsistent sets', () => {
    expect(financeSettingsError(DEFAULT_FINANCE_SETTINGS)).toBeNull();
    expect(financeSettingsError({ ...DEFAULT_FINANCE_SETTINGS, maxMonths: 10 })).not.toBeNull();
    expect(financeSettingsError({ ...DEFAULT_FINANCE_SETTINGS, stepMonths: 7 })).not.toBeNull();
    expect(financeSettingsError({ ...DEFAULT_FINANCE_SETTINGS, marginPercentPerYear: '150' })).not.toBeNull();
    expect(financeSettingsError({ ...DEFAULT_FINANCE_SETTINGS, maxSalaryRatioPercent: 0 })).not.toBeNull();
  });
});
