import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FINANCE_SETTINGS,
  allowedMonths,
  financeSettingsError,
  parseMarginScaled,
  parseMultiplier,
  quoteFinancing,
  type FinanceSettingsValues,
} from '../service/finance';

// Supplier file multipliers (DISPONIBILITE (3).xlsx), keyed by months.
const SUPPLIER_TABLE: Record<string, string> = {
  '12': '0.0975578424',
  '24': '0.0495073667',
  '36': '0.0344774149',
  '48': '0.0271752889',
  '60': '0.0228852796',
};
const withTable = (table: Record<string, string> | null): FinanceSettingsValues => ({
  ...DEFAULT_FINANCE_SETTINGS,
  installmentMultipliers: table,
});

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

describe('instalment table (supplier multipliers)', () => {
  const cash = BigInt(20800000); // 208 000 DA

  it('208 000 DA over 36 months is 7 171 DA a month and 258 156 DA in total', () => {
    const r = quoteFinancing(cash, 36, '8', SUPPLIER_TABLE);
    if (!r.ok) throw new Error(r.error.message);
    expect(r.value.monthlyCents).toBe(BigInt(717100));
    expect(r.value.totalCents).toBe(BigInt(25815600));
    expect(r.value.firstPaymentCents).toBe(BigInt(717100));
    expect(r.value.installmentMultiplier).toBe('0.0344774149');
  });

  it('all five durations match the independent reference', () => {
    const expected: Record<number, [bigint, bigint]> = {
      12: [BigInt(2029200), BigInt(24350400)],
      24: [BigInt(1029800), BigInt(24715200)],
      36: [BigInt(717100), BigInt(25815600)],
      48: [BigInt(565200), BigInt(27129600)],
      60: [BigInt(476000), BigInt(28560000)],
    };
    for (const [months, [monthly, total]] of Object.entries(expected)) {
      const r = quoteFinancing(cash, Number(months), '8', SUPPLIER_TABLE);
      if (!r.ok) throw new Error(r.error.message);
      expect(r.value.monthlyCents).toBe(monthly);
      expect(r.value.totalCents).toBe(total);
    }
  });

  it('rounds half up on exact .5 dinar boundaries', () => {
    const table = { '12': '0.1' };
    const at = (cashCents: number) => {
      const r = quoteFinancing(BigInt(cashCents), 12, '8', table);
      if (!r.ok) throw new Error(r.error.message);
      return r.value.monthlyCents;
    };
    expect(at(1500)).toBe(BigInt(200)); // 1.5 DA -> 2 DA
    expect(at(2500)).toBe(BigInt(300)); // 2.5 DA -> 3 DA
    expect(at(1499)).toBe(BigInt(100)); // 1.499 DA -> 1 DA
  });

  it('a duration missing from the table is VALIDATION', () => {
    const r = quoteFinancing(cash, 30, '8', SUPPLIER_TABLE);
    expect(r.ok).toBe(false);
  });

  it('a malformed multiplier stored in the table is VALIDATION', () => {
    expect(quoteFinancing(cash, 12, '8', { '12': '1.0' }).ok).toBe(false);
  });

  it('without a table the legacy result has no instalment fields', () => {
    const r = quoteFinancing(cash, 36, '8', null);
    if (!r.ok) throw new Error(r.error.message);
    expect(Object.keys(r.value).sort()).toEqual(['cashCents', 'marginPercent', 'monthlyCents', 'months', 'totalCents']);
    expect(r.value.totalCents).toBe(BigInt(25792000));
    expect(r.value.monthlyCents).toBe(BigInt(716444));
  });

  it('parseMultiplier accepts 0 < x <= 1 with up to 10 decimals and rejects the rest', () => {
    expect(parseMultiplier('0.0344774149')).toEqual({ num: BigInt(344774149), den: BigInt(10_000_000_000) });
    expect(parseMultiplier('0.0000000001')).not.toBeNull(); // 10 decimals
    expect(parseMultiplier('0.00000000001')).toBeNull(); // 11 decimals
    expect(parseMultiplier('0')).toBeNull();
    expect(parseMultiplier('0.0')).toBeNull();
    expect(parseMultiplier('1')).toBeNull();
    expect(parseMultiplier('1.0')).toBeNull();
    expect(parseMultiplier('0,03')).toBeNull();
    expect(parseMultiplier('.03')).toBeNull();
    expect(parseMultiplier('abc')).toBeNull();
  });

  it('a complete table validates', () => {
    expect(financeSettingsError(withTable(SUPPLIER_TABLE))).toBeNull();
  });

  it('rejects a missing key, an extra key, a value >= 1 and a non-decimal value', () => {
    const missing = { ...SUPPLIER_TABLE };
    delete missing['60'];
    expect(financeSettingsError(withTable(missing))).not.toBeNull();
    expect(financeSettingsError(withTable({ ...SUPPLIER_TABLE, '72': '0.02' }))).not.toBeNull();
    expect(financeSettingsError(withTable({ ...SUPPLIER_TABLE, '12': '1' }))).not.toBeNull();
    expect(financeSettingsError(withTable({ ...SUPPLIER_TABLE, '12': '1.5' }))).not.toBeNull();
    expect(financeSettingsError(withTable({ ...SUPPLIER_TABLE, '12': '0,0975' }))).not.toBeNull();
    expect(financeSettingsError(withTable({ ...SUPPLIER_TABLE, '12': '0.0' }))).not.toBeNull();
  });

  it('a table no longer matching min/max/step is rejected', () => {
    expect(financeSettingsError({ ...withTable(SUPPLIER_TABLE), maxMonths: 36 })).not.toBeNull();
  });
});
