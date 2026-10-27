// Facilité financing rules (Murabaha) per company: stored settings, allowed durations and the shared quote.
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { audit } from '@/core/audit';
import type { Ctx } from '@/core/ctx';
import { roundHalfUp } from '@/core/money';
import { requirePerm } from '@/core/perms';
import { err, ok, type Result } from '@/core/result';
import { creditFinanceSettings } from '../schema';

const ENTITY = 'credit_sales.finance_settings';

/** Denominator of the 12-month year at the margin scale: 12 x 10^6 (margin is scaled by 10^6 as a fraction). */
const YEAR_DENOM = BigInt(12_000_000);

/** Instalment multiplier as written by the supplier file: "0." followed by 1 to 10 decimals. */
const MULTIPLIER_RE = /^0\.\d{1,10}$/;

export interface FinanceSettingsValues {
  marginPercentPerYear: string;
  minMonths: number;
  maxMonths: number;
  stepMonths: number;
  minBasketCents: bigint;
  maxSalaryRatioPercent: number;
  /** Month key -> decimal multiplier (instalment = cash x multiplier). Null keeps the margin formula. */
  installmentMultipliers: Record<string, string> | null;
}

export const DEFAULT_FINANCE_SETTINGS: FinanceSettingsValues = {
  marginPercentPerYear: '8',
  minMonths: 12,
  maxMonths: 60,
  stepMonths: 12,
  minBasketCents: BigInt(4_000_000),
  maxSalaryRatioPercent: 30,
  installmentMultipliers: null,
};

export interface FinanceQuote {
  cashCents: bigint;
  totalCents: bigint;
  monthlyCents: bigint;
  months: number;
  marginPercent: string;
  /** Set only on the instalment-table path: the first instalment is paid at signing and equals the monthly amount. */
  firstPaymentCents?: bigint;
  /** Set only on the instalment-table path: the multiplier string used for this duration. */
  installmentMultiplier?: string;
}

/**
 * Parses a supplier multiplier such as "0.0344774149" into an exact fraction num / den (den = 10^decimals).
 * No floats. Null unless the string matches MULTIPLIER_RE and the value is in (0, 1].
 */
export function parseMultiplier(multiplier: string): { num: bigint; den: bigint } | null {
  if (!MULTIPLIER_RE.test(multiplier)) return null;
  const digits = multiplier.slice(2);
  const num = BigInt(digits);
  const den = BigInt(`1${'0'.repeat(digits.length)}`);
  if (num <= BigInt(0) || num > den) return null;
  return { num, den };
}

/** Parses a margin percent such as "8", "8.5" or "8.0000" into an integer: percent x 10^4 (no floats). Null when invalid. */
export function parseMarginScaled(marginPercent: string): bigint | null {
  const match = /^(\d{1,3})(?:\.(\d{1,4}))?$/.exec(marginPercent.trim());
  if (!match) return null;
  const whole = BigInt(match[1] as string);
  const frac = BigInt((match[2] ?? '').padEnd(4, '0') || '0');
  return whole * BigInt(10_000) + frac;
}

/** Allowed durations for a settings set: minMonths..maxMonths by stepMonths. */
export function allowedMonths(s: Pick<FinanceSettingsValues, 'minMonths' | 'maxMonths' | 'stepMonths'>): number[] {
  const out: number[] = [];
  for (let m = s.minMonths; m <= s.maxMonths; m += s.stepMonths) out.push(m);
  return out;
}

/**
 * Pure: quote for a cash basket and a duration.
 * Without an instalment table: Facilité's margin formula, financed total = cash x (1 + margin% x months / 12),
 * monthly = total / months, computed in one integer expression (no float, no truncation of margin x months / 12).
 *   total   = round(cash x (D + M x months) / D)
 *   monthly = round(cash x (D + M x months) / (D x months))    (from the unrounded total, as Facilité does)
 * where D = 12 x 10^6 and M = margin percent x 10^4 (see parseMarginScaled).
 * Example: 208 000 DA, 36 months, 8 % gives total 257 920 DA and monthly 716 444 centimes = 7 164.44 DA.
 *
 * With an instalment table (installmentMultipliers) and the duration present in it:
 *   monthly = round_half_up(cash x multiplier / 100) x 100 (whole dinars), total = monthly x months,
 *   firstPaymentCents = monthly. Example: 208 000 DA, 36 months, multiplier 0.0344774149 gives 7 171 DA a month.
 */
export function quoteFinancing(
  cashCents: bigint,
  months: number,
  marginPercent: string,
  installmentMultipliers: Record<string, string> | null = null,
): Result<FinanceQuote> {
  const marginScaled = parseMarginScaled(marginPercent);
  if (marginScaled === null) return err('VALIDATION', 'invalid margin', { field: 'marginPercent' });
  if (cashCents <= BigInt(0)) return err('VALIDATION', 'cash must be positive', { field: 'cashCents' });
  if (!Number.isInteger(months) || months < 1) return err('VALIDATION', 'invalid months', { field: 'months' });
  if (installmentMultipliers !== null) {
    const raw = Object.prototype.hasOwnProperty.call(installmentMultipliers, String(months))
      ? installmentMultipliers[String(months)]
      : undefined;
    if (raw === undefined) return err('VALIDATION', 'duration not in the instalment table', { field: 'months' });
    const multiplier = parseMultiplier(raw);
    if (multiplier === null) return err('VALIDATION', 'invalid instalment multiplier', { field: 'installmentMultipliers' });
    const hundred = BigInt(100);
    // cash (centimes) x num / den / 100 = whole dinars; round half up, then back to centimes.
    const monthlyCents = roundHalfUp(cashCents * multiplier.num, multiplier.den * hundred) * hundred;
    return ok({
      cashCents,
      totalCents: monthlyCents * BigInt(months),
      monthlyCents,
      months,
      marginPercent: marginPercent.trim(),
      firstPaymentCents: monthlyCents,
      installmentMultiplier: raw,
    });
  }
  const m = BigInt(months);
  // marginScaled = percent x 10^4, so percent / 100 x months / 12 = marginScaled x months / (12 x 10^6) = marginScaled x months / D
  const numerator = cashCents * (YEAR_DENOM + marginScaled * m);
  return ok({
    cashCents,
    totalCents: roundHalfUp(numerator, YEAR_DENOM),
    monthlyCents: roundHalfUp(numerator, YEAR_DENOM * m),
    months,
    marginPercent: marginPercent.trim(),
  });
}

/** Pure: validates a full settings set. Returns an error message or null. */
export function financeSettingsError(s: FinanceSettingsValues): string | null {
  if (parseMarginScaled(s.marginPercentPerYear) === null || Number(s.marginPercentPerYear) > 100) return 'invalid margin';
  if (!Number.isInteger(s.minMonths) || s.minMonths < 1 || s.minMonths > 120) return 'minMonths must be 1 to 120';
  if (!Number.isInteger(s.maxMonths) || s.maxMonths < s.minMonths || s.maxMonths > 120) return 'maxMonths must be minMonths to 120';
  if (!Number.isInteger(s.stepMonths) || s.stepMonths < 1) return 'stepMonths must be at least 1';
  if ((s.maxMonths - s.minMonths) % s.stepMonths !== 0) return 'maxMonths - minMonths must be a multiple of stepMonths';
  if (s.minBasketCents < BigInt(0)) return 'minBasketCents cannot be negative';
  if (!Number.isInteger(s.maxSalaryRatioPercent) || s.maxSalaryRatioPercent < 1 || s.maxSalaryRatioPercent > 100) {
    return 'maxSalaryRatioPercent must be 1 to 100';
  }
  // Checked last: allowedMonths needs the step checks above to pass.
  if (s.installmentMultipliers !== null) {
    const expected = allowedMonths(s).map(String).sort();
    const keys = Object.keys(s.installmentMultipliers).sort();
    if (keys.length !== expected.length || keys.some((k, i) => k !== expected[i])) {
      return 'installmentMultipliers must have exactly one key per allowed duration';
    }
    for (const k of keys) {
      const value = s.installmentMultipliers[k];
      if (typeof value !== 'string' || parseMultiplier(value) === null) {
        return `installmentMultipliers["${k}"] must be a decimal string 0.x with up to 10 decimals, in (0, 1]`;
      }
    }
  }
  return null;
}

/** Partial update body. Money is centimes as a decimal string. */
export const financeSettingsPatch = z
  .object({
    marginPercentPerYear: z.string().trim().regex(/^\d{1,3}(\.\d{1,4})?$/).optional(),
    minMonths: z.number().int().min(1).max(120).optional(),
    maxMonths: z.number().int().min(1).max(120).optional(),
    stepMonths: z.number().int().min(1).max(120).optional(),
    minBasketCents: z.string().regex(/^\d{1,15}$/).optional(),
    maxSalaryRatioPercent: z.number().int().min(1).max(100).optional(),
    installmentMultipliers: z.record(z.string(), z.string()).nullable().optional(),
  })
  .strict();
export type FinanceSettingsPatch = z.infer<typeof financeSettingsPatch>;

/** Reads the company settings without a permission check. Used by the quote, which runs after the API key scope check. */
export async function loadFinanceSettings(ctx: Ctx): Promise<FinanceSettingsValues> {
  const [row] = await ctx.tx
    .select({
      marginPercentPerYear: creditFinanceSettings.marginPercentPerYear,
      minMonths: creditFinanceSettings.minMonths,
      maxMonths: creditFinanceSettings.maxMonths,
      stepMonths: creditFinanceSettings.stepMonths,
      minBasketCents: creditFinanceSettings.minBasketCents,
      maxSalaryRatioPercent: creditFinanceSettings.maxSalaryRatioPercent,
      installmentMultipliers: creditFinanceSettings.installmentMultipliers,
    })
    .from(creditFinanceSettings)
    .where(eq(creditFinanceSettings.companyId, ctx.companyId))
    .limit(1);
  return row ? { ...row } : DEFAULT_FINANCE_SETTINGS;
}

export async function getFinanceSettings(ctx: Ctx): Promise<Result<FinanceSettingsValues>> {
  const perm = requirePerm(ctx, 'credit_sales.contract.read');
  if (!perm.ok) return perm;
  return ok(await loadFinanceSettings(ctx));
}

/** Merges a patch over the stored settings, validates, and upserts. */
export async function saveFinanceSettings(ctx: Ctx, patch: FinanceSettingsPatch): Promise<Result<FinanceSettingsValues>> {
  const perm = requirePerm(ctx, 'credit_sales.contract.write');
  if (!perm.ok) return perm;
  const current = await loadFinanceSettings(ctx);
  const next: FinanceSettingsValues = {
    marginPercentPerYear: patch.marginPercentPerYear ?? current.marginPercentPerYear,
    minMonths: patch.minMonths ?? current.minMonths,
    maxMonths: patch.maxMonths ?? current.maxMonths,
    stepMonths: patch.stepMonths ?? current.stepMonths,
    minBasketCents: patch.minBasketCents !== undefined ? BigInt(patch.minBasketCents) : current.minBasketCents,
    maxSalaryRatioPercent: patch.maxSalaryRatioPercent ?? current.maxSalaryRatioPercent,
    // null clears the table; undefined keeps the stored one.
    installmentMultipliers: patch.installmentMultipliers !== undefined ? patch.installmentMultipliers : current.installmentMultipliers,
  };
  const problem = financeSettingsError(next);
  if (problem) return err('VALIDATION', problem, { field: 'finance' });

  const [existing] = await ctx.tx
    .select({ id: creditFinanceSettings.id })
    .from(creditFinanceSettings)
    .where(eq(creditFinanceSettings.companyId, ctx.companyId))
    .limit(1);
  if (existing) {
    await ctx.tx.update(creditFinanceSettings).set({ ...next, updatedAt: new Date() }).where(eq(creditFinanceSettings.id, existing.id));
    await audit(ctx, { entity: ENTITY, recordId: existing.id, action: 'update', before: current, after: next });
  } else {
    const [row] = await ctx.tx
      .insert(creditFinanceSettings)
      .values({ ...next, companyId: ctx.companyId, createdBy: ctx.userId })
      .returning({ id: creditFinanceSettings.id });
    if (!row) return err('INTERNAL', 'Insert returned no row');
    await audit(ctx, { entity: ENTITY, recordId: row.id, action: 'create', after: next });
  }
  // Re-read so the response matches GET (the numeric column comes back with its scale, e.g. "10.5000").
  return ok(await loadFinanceSettings(ctx));
}

/** Quote for a cash basket and a duration, using the company's stored settings. Validates basket and duration. */
export async function quoteForCompany(ctx: Ctx, cashCents: bigint, months: number): Promise<Result<FinanceQuote>> {
  const settings = await loadFinanceSettings(ctx);
  if (cashCents < settings.minBasketCents) {
    return err('VALIDATION', 'basket below the minimum financed amount', { field: 'cashCents' });
  }
  if (!allowedMonths(settings).includes(months)) {
    return err('VALIDATION', 'duration not allowed', { field: 'months' });
  }
  return quoteFinancing(cashCents, months, settings.marginPercentPerYear, settings.installmentMultipliers);
}
