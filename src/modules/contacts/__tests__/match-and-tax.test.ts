import { describe, expect, it } from 'vitest';
import { findDuplicates, type DuplicateExisting } from '../service/duplicates';
import { phoneMatchKey, nameTokens, tokenOverlap, taxIdMatchKey } from '../service/match-keys';
import { checkTaxId, needsTaxIdReview } from '../service/tax-ids';

describe('phoneMatchKey', () => {
  it.each([
    ['0555123456', '555123456'],
    ['0555 12 34 56', '555123456'],
    ['+213 555 12 34 56', '555123456'],
    ['00213555123456', '555123456'],
    ['+213(0)555-12-34-56', '555123456'],
  ])('normalises %s', (raw, key) => {
    expect(phoneMatchKey(raw)).toBe(key);
  });

  it('returns null for empty or too-short input', () => {
    expect(phoneMatchKey(null)).toBeNull();
    expect(phoneMatchKey('  ')).toBeNull();
    expect(phoneMatchKey('12')).toBeNull();
  });
});

describe('name matching', () => {
  it('ignores case and diacritics for Latin names', () => {
    expect(nameTokens('  Amina  BENALÍ ')).toEqual(['amina', 'benali']);
  });

  it('keeps Arabic as typed', () => {
    expect(nameTokens('أمينة بن علي')).toEqual(['أمينة', 'بن', 'علي']);
  });

  it('scores token overlap', () => {
    expect(tokenOverlap(['amina', 'benali'], ['benali', 'amina'])).toBe(1);
    expect(tokenOverlap(['amina', 'benali'], ['amina', 'kaci'])).toBeCloseTo(1 / 3);
    expect(tokenOverlap([], ['amina'])).toBe(0);
  });
});

describe('findDuplicates', () => {
  const existing: DuplicateExisting[] = [
    { id: 'p1', displayName: 'Benali Amina', phone: '0555123456', email: 'Amina@Example.dz' },
    { id: 'p2', displayName: 'Entreprise Oran SARL', nif: '099031000123456', rc: '31/00-1234567 B 20' },
    { id: 'p3', displayName: 'Kaci Yacine', phone: '0661000000' },
  ];

  it('matches a phone written differently', () => {
    const m = findDuplicates({ displayName: 'Autre', phone: '+213 555 12 34 56' }, existing);
    expect(m).toEqual([{ partnerId: 'p1', reasons: ['phone'], blocking: false }]);
  });

  it('matches the email case-insensitively', () => {
    const m = findDuplicates({ displayName: 'Autre', email: 'amina@example.dz' }, existing);
    expect(m.map((x) => x.reasons)).toEqual([['email']]);
  });

  it('matches a fuzzy name with reordered tokens', () => {
    const m = findDuplicates({ displayName: 'amina benali' }, existing);
    expect(m).toEqual([{ partnerId: 'p1', reasons: ['name'], blocking: false }]);
  });

  it('blocks on an exact NIF or RC, ignoring separators', () => {
    const byNif = findDuplicates({ displayName: 'X', nif: '099 031 000 123 456' }, existing);
    expect(byNif[0]).toMatchObject({ partnerId: 'p2', blocking: true });
    const byRc = findDuplicates({ displayName: 'X', rc: '31/00 1234567 b 20' }, existing);
    expect(byRc[0]).toMatchObject({ partnerId: 'p2', blocking: true });
  });

  it('returns nothing for a new, unrelated contact', () => {
    expect(findDuplicates({ displayName: 'Zoubir Hadj', phone: '0770000001' }, existing)).toEqual([]);
  });
});

describe('taxIdMatchKey', () => {
  it('strips separators and uppercases', () => {
    expect(taxIdMatchKey(' 31/00-1234567 b 20 ')).toBe('31001234567B20');
  });
});

describe('checkTaxId', () => {
  it('accepts an empty optional value', () => {
    expect(checkTaxId('nif', '')).toEqual({ ok: true });
    expect(needsTaxIdReview('ai', null)).toBe(false);
  });

  it('checks NIF and NIS as 15 digits', () => {
    expect(checkTaxId('nif', '099 031 000 123 456')).toEqual({ ok: true });
    expect(checkTaxId('nif', '12345')).toEqual({ ok: false, reason: 'format' });
    expect(checkTaxId('nis', '1234567890123456')).toEqual({ ok: false, reason: 'format' });
    expect(needsTaxIdReview('nis', '123456789012345')).toBe(false);
  });

  it('checks AI as 11 digits', () => {
    expect(checkTaxId('ai', '12345678901')).toEqual({ ok: true });
    expect(needsTaxIdReview('ai', '1234567890')).toBe(true);
  });

  it('checks RC leniently: wilaya, year, sequence', () => {
    expect(checkTaxId('rc', '31/00-1234567 B 20')).toEqual({ ok: true });
    expect(checkTaxId('rc', 'ABC')).toEqual({ ok: false, reason: 'format' });
    expect(checkTaxId('rc', '99/00-1234567 B 20')).toEqual({ ok: false, reason: 'wilaya' });
  });
});
