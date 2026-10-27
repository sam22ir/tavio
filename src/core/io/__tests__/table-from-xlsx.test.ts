import { describe, expect, it } from 'vitest';
import { tableFromXlsx, xlsxMessageKey } from '../table-from-xlsx';
import { XlsxError } from '../xlsx-read';

describe('tableFromXlsx', () => {
  it('takes the first non-empty row as headers and drops fully empty data rows', () => {
    const table = tableFromXlsx(['S1'], 'S1', [
      ['Nom', 'Téléphone'],
      ['Ahmed', '0550'],
      ['', '  '],
      ['Yasmine', ''],
    ]);
    expect(table.headers).toEqual(['Nom', 'Téléphone']);
    expect(table.rows).toEqual([['Ahmed', '0550'], ['Yasmine', '']]);
    expect(table.sheets).toEqual(['S1']);
    expect(table.sheet).toBe('S1');
  });

  it('returns no headers and no rows for an empty input', () => {
    const table = tableFromXlsx([], '', []);
    expect(table.headers).toEqual([]);
    expect(table.rows).toEqual([]);
  });
});

describe('xlsxMessageKey', () => {
  it('maps reader error codes to translation keys', () => {
    expect(xlsxMessageKey(new XlsxError('xlsx_encrypted', 'x'))).toBe('xlsx_encrypted');
    expect(xlsxMessageKey(new XlsxError('xlsx_too_large', 'x'))).toBe('xlsx_too_large');
    expect(xlsxMessageKey(new XlsxError('xlsx_unsupported_xls', 'x'))).toBe('xls_unsupported');
    expect(xlsxMessageKey(new XlsxError('xlsx_empty', 'x'))).toBe('parse_error');
    expect(xlsxMessageKey(new XlsxError('xlsx_invalid', 'x'))).toBe('xlsx_invalid');
    expect(xlsxMessageKey(new Error('boom'))).toBe('xlsx_invalid');
  });
});
