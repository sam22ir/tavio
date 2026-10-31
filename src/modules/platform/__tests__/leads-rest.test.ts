import { describe, expect, it } from 'vitest';
import { leadBody, leadFromFacilite, permsForScopes, resolveWilayaCode } from '../service/rest';

// The exact object Revora Facilité builds in its src/app/api/requests/route.ts (pins the contract on both sides).
const FACILITE_PAYLOAD = {
  source: 'revora-facilite',
  channel: 'web',
  name: 'Test User',
  phone: '0550123456',
  wilaya: 'Alger',
  locale: 'fr',
  employment: 'Employé secteur public',
  salaryPaidVia: 'Compte CCP',
  netSalaryDzd: 65000,
  months: 36,
  cashTotalDzd: 208000,
  financedTotalDzd: 257920,
  monthlyDzd: 7164,
  items: [
    { id: 107, name: 'Lave-linge Condor Luna 10,5 kg', priceDzd: 112000 },
    { id: 102, name: 'Lave-vaisselle pose libre inox', priceDzd: 96000 },
  ],
};

describe('leads REST body', () => {
  it('accepts the Facilité payload', () => {
    expect(leadBody.safeParse(FACILITE_PAYLOAD).success).toBe(true);
  });
  it('rejects missing items, bad salary and huge amounts', () => {
    expect(leadBody.safeParse({ ...FACILITE_PAYLOAD, items: [] }).success).toBe(false);
    expect(leadBody.safeParse({ ...FACILITE_PAYLOAD, netSalaryDzd: 0 }).success).toBe(false);
    expect(leadBody.safeParse({ ...FACILITE_PAYLOAD, cashTotalDzd: 1e15 }).success).toBe(false);
  });
  it('maps leads:write to the lead permissions createLead checks', () => {
    expect(permsForScopes(['leads:write'])).toEqual(new Set(['crm.lead.write', 'crm.lead.read']));
  });
});

describe('leadFromFacilite', () => {
  const { input, note } = leadFromFacilite(leadBody.parse(FACILITE_PAYLOAD));
  it('maps to crm.lead fields', () => {
    expect(input).toMatchObject({ contactName: 'Test User', phone: '0550123456', channel: 'web', source: 'website', wilayaCode: '16' });
    expect(input.name).toBe('Facilité — Lave-linge Condor Luna 10,5 kg (+1)');
    expect(input.expectedRevenueCents).toBe(20_800_000n);
  });
  it('carries the financing details in the note', () => {
    expect(note).toContain('Lave-vaisselle pose libre inox');
    expect(note).toMatch(/36 mois/);
    expect(note).toMatch(/7\s164 DA/);
  });
});

describe('resolveWilayaCode', () => {
  it('resolves codes and names, ignoring accents and case', () => {
    expect(resolveWilayaCode('16')).toBe('16');
    expect(resolveWilayaCode('alger')).toBe('16');
    expect(resolveWilayaCode('Bejaia')).toBe('06');
    expect(resolveWilayaCode('somewhere')).toBeUndefined();
    expect(resolveWilayaCode('5')).toBe('05');
    expect(resolveWilayaCode('16 - Alger')).toBe('16');
    expect(resolveWilayaCode('Tébessa')).toBe('12');
    expect(resolveWilayaCode('99')).toBeUndefined();
    expect(resolveWilayaCode('الجزائر')).toBe('16');
    expect(resolveWilayaCode('ولاية وهران')).toBe('31');
    expect(resolveWilayaCode('أدرار')).toBe('01');
    expect(resolveWilayaCode('سطيف')).toBe('19');
    expect(resolveWilayaCode('تبسة')).toBe('12');
    expect(resolveWilayaCode('١٦ - الجزائر')).toBe('16');
    expect(resolveWilayaCode('Wilaya de Blida')).toBe('09');
    expect(resolveWilayaCode('Algiers')).toBe('16');
    expect(resolveWilayaCode('Bordj Bou Arreridj')).toBe('34');
    expect(resolveWilayaCode(undefined)).toBeUndefined();
  });
});
