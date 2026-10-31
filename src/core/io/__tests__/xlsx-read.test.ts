import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { expandExponent, readXlsx } from '../xlsx-read';
import { toXlsx } from '../xlsx';
import { crc32 } from '../zip';
import type { IoColumn } from '../cells';

const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const RELS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PKG_RELS = 'http://schemas.openxmlformats.org/package/2006/relationships';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

type Method = 0 | 8;

interface Part {
  name: string;
  text?: string;
  data?: Uint8Array;
  method?: Method;
  flags?: number;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of parts) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

/** Hand-built zip: local headers, central directory and EOCD. Deflate data comes from node:zlib (test only). */
function zip(parts: Part[]): Uint8Array {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const part of parts) {
    const name = enc.encode(part.name);
    const raw = part.data ?? enc.encode(part.text ?? '');
    const method = part.method ?? 0;
    const body = method === 8 ? new Uint8Array(deflateRawSync(raw)) : raw;
    const crc = crc32(raw);
    const flags = part.flags ?? 0x800;

    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, flags, true);
    lv.setUint16(8, method, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, body.length, true);
    lv.setUint32(22, raw.length, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);

    const central = new Uint8Array(46 + name.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, flags, true);
    cv.setUint16(10, method, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, body.length, true);
    cv.setUint32(24, raw.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    central.set(name, 46);

    chunks.push(local, body);
    centrals.push(central);
    offset += local.length + body.length;
  }
  const cdSize = centrals.reduce((n, c) => n + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, parts.length, true);
  ev.setUint16(10, parts.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  return concat([...chunks, ...centrals, eocd]);
}

function sheetXml(rowsXml: string): string {
  return `${HEAD}<worksheet xmlns="${MAIN}"><sheetData>${rowsXml}</sheetData></worksheet>`;
}

function workbookXml(names: string[]): string {
  const sheets = names.map((n, i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('');
  return `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${RELS}"><sheets>${sheets}</sheets></workbook>`;
}

function relsXml(targets: string[]): string {
  const rels = targets
    .map((t, i) => `<Relationship Id="rId${i + 1}" Type="${RELS}/worksheet" Target="${t}"/>`)
    .join('');
  return `${HEAD}<Relationships xmlns="${PKG_RELS}">${rels}</Relationships>`;
}

interface BookOptions {
  names?: string[];
  targets?: string[];
  shared?: string;
  method?: Method;
}

/** A workbook with the given sheet XML bodies (sheet1.xml, sheet2.xml, ...). */
function book(sheets: string[], opts: BookOptions = {}): Uint8Array {
  const names = opts.names ?? sheets.map((_, i) => `Sheet${i + 1}`);
  const targets = opts.targets ?? sheets.map((_, i) => `worksheets/sheet${i + 1}.xml`);
  const method = opts.method ?? 0;
  const parts: Part[] = [
    { name: '[Content_Types].xml', text: `${HEAD}<Types/>`, method },
    { name: 'xl/workbook.xml', text: workbookXml(names), method },
    { name: 'xl/_rels/workbook.xml.rels', text: relsXml(targets), method },
  ];
  sheets.forEach((xml, i) => parts.push({ name: `xl/worksheets/sheet${i + 1}.xml`, text: xml, method }));
  if (opts.shared !== undefined) parts.push({ name: 'xl/sharedStrings.xml', text: opts.shared, method });
  return zip(parts);
}

const inline = (ref: string, text: string) => `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${text}</t></is></c>`;

describe.each([0, 8] as const)('readXlsx with method %i', (method) => {
  it('reads back a workbook written by toXlsx, including Arabic, quotes, leading zeros and long text', async () => {
    const columns: IoColumn[] = [
      { key: 'code', header: 'Code' },
      { key: 'name', header: 'Nom' },
      { key: 'qty', header: 'Qté', type: 'number' },
      { key: 'amount', header: 'Montant', type: 'money' },
    ];
    const long = 'Lorem ipsum & <dolor> "sit" '.repeat(1500);
    const rows = [
      { code: '007', name: 'شركة "النور" & Fils <A>', qty: 3, amount: '150050' },
      { code: '0001', name: long, qty: 0, amount: '5' },
    ];
    const bytes = toXlsx(rows, columns, { sheetName: 'Données' });
    const table = await readXlsx(bytes);
    expect(table.sheets).toEqual(['Données']);
    expect(table.sheet).toBe('Données');
    expect(table.rows).toHaveLength(3);
    expect(table.rows[0]).toEqual(['Code', 'Nom', 'Qté', 'Montant']);
    expect(table.rows[1]?.[0]).toBe('007');
    expect(table.rows[1]?.[1]).toBe('شركة "النور" & Fils <A>');
    expect(table.rows[1]?.[2]).toBe('3');
    expect(table.rows[2]?.[0]).toBe('0001');
    expect(table.rows[2]?.[1]).toBe(long);
  });

  it('handles shared strings with rich text and phonetic runs, sparse columns, types and formulas', async () => {
    const shared = `${HEAD}<sst xmlns="${MAIN}" count="3" uniqueCount="3">` +
      '<si><t>Plain</t></si>' +
      '<si><r><rPr><b/></rPr><t>Gras </t></r><r><t xml:space="preserve">et</t></r><rPh sb="0" eb="1"><t>PHON</t></rPh></si>' +
      '<si><t xml:space="preserve">  spaced &amp; &lt;x&gt; </t></si>' +
      '</sst>';
    const row1 = '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c><c r="AB1" t="s"><v>2</v></c></row>';
    const row2 =
      '<row r="2">' +
      '<c r="A2" t="inlineStr"><is><r><t>In</t></r><r><t>line</t></r></is></c>' +
      '<c r="B2" t="str"><f>A1&amp;"x"</f><v>Plain-x</v></c>' +
      '<c r="C2" t="b"><v>1</v></c><c r="D2" t="b"><v>0</v></c>' +
      '<c r="E2" t="n"><v>007.50</v></c><c r="F2" t="e"><v>#N/A</v></c>' +
      '<c r="G2"><f>1+1</f><v>2</v></c><c r="H2"/>' +
      '</row>';
    const row4 = '<row r="4"><c r="D4" t="inlineStr"><is><t></t></is></c></row>';
    const table = await readXlsx(book([sheetXml(row1 + row2 + row4)], { shared, method }));
    expect(table.rows).toHaveLength(2);
    const [first, second] = table.rows as [string[], string[]];
    expect(first).toHaveLength(28);
    expect(first[0]).toBe('Plain');
    expect(first[1]).toBe('');
    expect(first[2]).toBe('Gras et');
    expect(first[27]).toBe('  spaced & <x> ');
    expect(second.slice(0, 8)).toEqual(['Inline', 'Plain-x', 'TRUE', 'FALSE', '007.50', '', '2', '']);
  });

  it('reads sheets selected by index and by name, and resolves absolute targets', async () => {
    const a = sheetXml(`<row r="1">${inline('A1', 'alpha')}</row>`);
    const b = sheetXml(`<row r="1">${inline('A1', 'beta')}</row>`);
    const bytes = book([a, b], { names: ['Clients', 'Produits'], targets: ['worksheets/sheet1.xml', '/xl/worksheets/sheet2.xml'], method });
    const first = await readXlsx(bytes);
    expect(first.sheets).toEqual(['Clients', 'Produits']);
    expect(first.sheet).toBe('Clients');
    expect(first.rows).toEqual([['alpha']]);
    expect((await readXlsx(bytes, { sheet: 1 })).rows).toEqual([['beta']]);
    const byName = await readXlsx(bytes, { sheet: 'Produits' });
    expect(byName.sheet).toBe('Produits');
    expect(byName.rows).toEqual([['beta']]);
    await expect(readXlsx(bytes, { sheet: 2 })).rejects.toThrow(/^xlsx_invalid:/);
    await expect(readXlsx(bytes, { sheet: 'Absent' })).rejects.toThrow(/^xlsx_invalid:/);
  });

  it('finds the header on row 3 after two empty rows and drops empty rows between data', async () => {
    const xml = sheetXml(
      '<row r="1"/><row r="2" spans="1:2"/>' +
      `<row r="3">${inline('A3', 'Code')}${inline('B3', 'Nom')}</row>` +
      '<row r="4"/>' +
      `<row r="5">${inline('A5', 'X1')}</row>`,
    );
    const table = await readXlsx(book([xml], { method }));
    expect(table.rows).toEqual([['Code', 'Nom'], ['X1', '']]);
  });

  it('stops early on 300,000 trailing empty rows and never reads the sentinel behind them', async () => {
    const trailing = Array.from({ length: 300_000 }, (_, i) => `<row r="${i + 10}"/>`).join('');
    const xml = sheetXml(
      `<row r="1">${inline('A1', 'Code')}</row>` +
      `<row r="2">${inline('A2', 'X1')}</row>` +
      trailing +
      `<row r="300020">${inline('A300020', 'SENTINEL')}</row>`,
    );
    const started = Date.now();
    // The sheet is about 5 MB uncompressed. A 1 MB cap only passes if reading stops early.
    const table = await readXlsx(book([xml], { method }), { maxUncompressedBytes: 1024 * 1024 });
    expect(Date.now() - started).toBeLessThan(5000);
    expect(table.rows).toEqual([['Code'], ['X1']]);
  });

  it('decodes XML entities in one pass and replaces invalid code points', async () => {
    const text = 'a &amp;lt; b &#x1F600; &#233; &#xD800; &#0; &#x110000; &quot;&apos;';
    const table = await readXlsx(book([sheetXml(`<row r="1"><c r="A1" t="inlineStr"><is><t>${text}</t></is></c></row>`)], { method }));
    expect(table.rows).toEqual([['a &lt; b 😀 é � � � "\'']]);
  });

  it('ignores styled empty cells at the column limit', async () => {
    const xml = sheetXml(`<row r="1">${inline('A1', 'H')}<c r="XFD1" s="1"/></row>`);
    const table = await readXlsx(book([xml], { method }));
    expect(table.rows).toEqual([['H']]);
  });

  it('stops after maxRows non-empty rows', async () => {
    const rows = Array.from({ length: 10 }, (_, i) => `<row r="${i + 1}">${inline(`A${i + 1}`, `v${i}`)}</row>`).join('');
    const table = await readXlsx(book([sheetXml(rows)], { method }), { maxRows: 3 });
    expect(table.rows).toEqual([['v0'], ['v1'], ['v2']]);
  });

  it('throws xlsx_too_large when the sheet exceeds the byte cap', async () => {
    const big = sheetXml(`<row r="1">${inline('A1', 'x'.repeat(5000))}</row>`);
    await expect(readXlsx(book([big], { method }), { maxUncompressedBytes: 1000 })).rejects.toThrow(/^xlsx_too_large:/);
  });

  it('throws xlsx_empty for a sheet without data', async () => {
    await expect(readXlsx(book([sheetXml('<row r="1"/>')], { method }))).rejects.toThrow(/^xlsx_empty:/);
  });
});

describe('readXlsx errors', () => {
  it('rejects an encrypted zip entry', async () => {
    const bytes = zip([{ name: 'xl/workbook.xml', text: workbookXml(['S']), flags: 0x801 }]);
    await expect(readXlsx(bytes)).rejects.toThrow(/^xlsx_encrypted:/);
  });

  it('rejects garbage input as invalid', async () => {
    const bytes = new TextEncoder().encode('this is plain text, not a workbook at all, padded to be long enough');
    await expect(readXlsx(bytes)).rejects.toThrow(/^xlsx_invalid:/);
  });

  it('rejects zip64 archives with a clear message', async () => {
    const bytes = book([sheetXml(`<row r="1">${inline('A1', 'a')}</row>`)]);
    const view = new DataView(bytes.buffer);
    view.setUint16(bytes.length - 22 + 10, 0xffff, true);
    await expect(readXlsx(bytes)).rejects.toThrow(/^xlsx_invalid: zip64/);
  });

  it('rejects legacy .xls by magic bytes', async () => {
    const bytes = new Uint8Array(600);
    bytes.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    await expect(readXlsx(bytes)).rejects.toThrow(/^xlsx_unsupported_xls:/);
  });

  it('maps an OLE password-protected workbook to xlsx_encrypted', async () => {
    const bytes = new Uint8Array(800);
    bytes.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    const marker = Array.from('EncryptedPackage', (c) => [c.charCodeAt(0), 0]).flat();
    bytes.set(marker, 400);
    await expect(readXlsx(bytes)).rejects.toThrow(/^xlsx_encrypted:/);
  });
});

describe('expandExponent', () => {
  it('writes exponent notation out in full without rounding', () => {
    expect(expandExponent('6.64376688E8')).toBe('664376688');
    expect(expandExponent('7.91466712E8')).toBe('791466712');
    expect(expandExponent('6.616863E8')).toBe('661686300');
    expect(expandExponent('1E3')).toBe('1000');
    expect(expandExponent('1.5E-3')).toBe('0.0015');
    expect(expandExponent('-2.5E2')).toBe('-250');
    expect(expandExponent('1.2345678901234567E17')).toBe('123456789012345670');
  });
  it('leaves everything else alone', () => {
    for (const v of ['0550123456', '12.5', 'Alger', 'E5', '1E', '']) expect(expandExponent(v)).toBe(v);
  });
});
