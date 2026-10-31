import { describe, expect, it } from 'vitest';
import { autoMapColumns, mapRecord } from '@/core/io';
import { IMPORT_TARGETS, importFieldsFor } from './targets';

describe('import targets', () => {
  const partner = IMPORT_TARGETS['contacts.partner'];
  const product = IMPORT_TARGETS['products.product'];

  it('maps French headers and validates a valid contact row', () => {
    const fields = importFieldsFor(partner, 'fr');
    const headers = ['Type', 'Prénom', 'Nom', 'Téléphone', 'Client'];
    const mapping = autoMapColumns(headers, fields);
    expect(mapping.kind).toBe(0);
    expect(mapping.firstName).toBe(1);
    const raw = mapRecord(['Personne physique', 'Ali', 'Benali', '0550 12 34 56', 'oui'], {
      ...Object.fromEntries(fields.map((f) => [f.key, null])),
      kind: 0,
      firstName: 1,
      lastName: 2,
      phone: 3,
      isCustomer: 4,
    });
    const parsed = partner.parse(raw);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.keys).toEqual(['phone:+213550123456']);
  });

  it('reports field issues for an invalid contact row', () => {
    const parsed = partner.parse({ kind: 'individual', firstName: '', lastName: 'Benali', isCustomer: 'true' });
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.issues.length).toBeGreaterThan(0);
  });

  it('defaults product active to true and derives a SKU key', () => {
    const parsed = product.parse({
      name: 'Ciment', kind: 'goods', sku: 'CIM-1', salePriceCents: '1500.50', costCents: '1200', active: '',
    });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.keys).toEqual(['sku:CIM-1']);
  });
});

describe('crm.lead import from a spreadsheet', () => {
  it('maps common spreadsheet headers to lead fields', () => {
    const fields = importFieldsFor(IMPORT_TARGETS['crm.lead'], 'en');
    const mapping = autoMapColumns(['Full Name', 'Téléphone', 'Wilaya', 'E-mail'], fields);
    expect(mapping).toMatchObject({ name: 0, phone: 1, wilayaCode: 2, email: 3 });
  });
});

describe('crm.lead row parsing', () => {
  const parse = (raw: Record<string, string>) => IMPORT_TARGETS['crm.lead'].parse(raw, 'en');
  it('accepts a wilaya name or "code - name" and stores the code', () => {
    for (const [wilaya, code] of [['Alger', '16'], ['16 - Alger', '16'], ['5', '05'], ['Sétif', '19']] as const) {
      const r = parse({ name: 'Ali', wilayaCode: wilaya });
      expect(r.ok && (r.value as { wilayaCode?: string }).wilayaCode).toBe(code);
    }
  });
  it('uses the contact name as title when the title is empty', () => {
    const r = parse({ name: '', contactName: 'Samir', phone: '0559935601' });
    expect(r.ok && (r.value as { name: string }).name).toBe('Samir');
  });
  it('still rejects an unknown wilaya', () => {
    expect(parse({ name: 'Ali', wilayaCode: 'Nowhere' }).ok).toBe(false);
  });
});

describe('phone numbers that lost their leading zero in Excel', () => {
  it('gets the 0 back on lead imports', () => {
    const r = IMPORT_TARGETS['crm.lead'].parse({ name: 'Ali', phone: '664376688' }, 'en');
    expect(r.ok && (r.value as { phone?: string }).phone).toBe('0664376688');
  });
  it('leaves complete numbers alone', () => {
    const r = IMPORT_TARGETS['crm.lead'].parse({ name: 'Ali', phone: '0664376688' }, 'en');
    expect(r.ok && (r.value as { phone?: string }).phone).toBe('0664376688');
  });
});
