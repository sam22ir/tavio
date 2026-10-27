import { readXlsx, XlsxError, type ReadXlsxOptions } from './xlsx-read';

export interface XlsxImportTable {
  sheets: string[];
  sheet: string;
  headers: string[];
  /** Data rows after the header; fully empty rows are dropped. */
  rows: string[][];
}

/** Message keys (in the io.import namespace) for an error raised while reading a workbook. */
export type XlsxMessageKey = 'xlsx_encrypted' | 'xlsx_too_large' | 'xlsx_invalid' | 'xls_unsupported' | 'parse_error';

/** Splits a workbook read into header (first non-empty row) and data rows. Pure, no React. */
export function tableFromXlsx(sheets: string[], sheet: string, rows: string[][]): XlsxImportTable {
  const [headers = [], ...body] = rows;
  return {
    sheets,
    sheet,
    headers,
    rows: body.filter((row) => row.some((cell) => cell.trim() !== '')),
  };
}

/** Reads a workbook and builds the import table. Throws XlsxError (or a plain Error for unexpected failures). */
export async function readXlsxTable(
  bytes: Uint8Array,
  opts: ReadXlsxOptions = {},
): Promise<XlsxImportTable> {
  const result = await readXlsx(bytes, opts);
  return tableFromXlsx(result.sheets, result.sheet, result.rows);
}

/** Maps an error from readXlsx to a translation key. Unknown errors fall back to xlsx_invalid. */
export function xlsxMessageKey(error: unknown): XlsxMessageKey {
  const code = error instanceof XlsxError ? error.code : null;
  switch (code) {
    case 'xlsx_encrypted':
      return 'xlsx_encrypted';
    case 'xlsx_too_large':
      return 'xlsx_too_large';
    case 'xlsx_unsupported_xls':
      return 'xls_unsupported';
    case 'xlsx_empty':
      return 'parse_error';
    default:
      return 'xlsx_invalid';
  }
}
