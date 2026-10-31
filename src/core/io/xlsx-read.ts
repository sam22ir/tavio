// Reads .xlsx workbooks in the browser and on Workers, without a dependency.
// The zip container is parsed here, entries are inflated with DecompressionStream('deflate-raw'),
// and the sheet XML is consumed chunk by chunk: a sheet with hundreds of thousands of empty
// formatted <row> elements is never held in memory, reading stops once the data has ended.
// The input is untrusted: every offset is bounds-checked, no XML parser or eval is used.

export interface ReadXlsxOptions {
  /** 0-based index or exact sheet name. Default: the first sheet. */
  sheet?: number | string;
  /** Stop after this many non-empty rows (the header row counts). Default 100000. */
  maxRows?: number;
  /** Stop after this many consecutive empty rows that follow at least one non-empty row. Default 200. */
  stopAfterEmptyRows?: number;
  /** Byte cap on decompressed data: applies to the sheet (default 256 MiB) and to other parts (default 64 MiB). */
  maxUncompressedBytes?: number;
}

export interface XlsxTable {
  sheets: string[];
  sheet: string;
  /** Non-empty rows in file order, padded to the same width. Empty rows are dropped. */
  rows: string[][];
}

export type XlsxErrorCode =
  | 'xlsx_invalid'
  | 'xlsx_encrypted'
  | 'xlsx_too_large'
  | 'xlsx_empty'
  | 'xlsx_unsupported_xls';

/** Error whose message starts with a stable code, e.g. "xlsx_too_large: ...". */
export class XlsxError extends Error {
  readonly code: XlsxErrorCode;

  constructor(code: XlsxErrorCode, detail: string) {
    super(`${code}: ${detail}`);
    this.name = 'XlsxError';
    this.code = code;
  }
}

const DEFAULT_MAX_ROWS = 100_000;
const DEFAULT_STOP_EMPTY = 200;
const PART_LIMIT = 64 * 1024 * 1024;
const SHEET_LIMIT = 256 * 1024 * 1024;
const INPUT_CHUNK = 16 * 1024;
const MAX_COLUMNS = 16384;
const MAX_PENDING_CHARS = 32 * 1024 * 1024;
const TAIL_KEEP = 64;

const EOCD_SIG = 0x06054b50;
const ZIP64_LOCATOR_SIG = 0x07064b50;
const CD_SIG = 0x02014b50;
const LOCAL_SIG = 0x04034b50;

// Optional namespace prefix, e.g. "x:" in some generators' output.
const NS = '(?:[A-Za-z_][\\w.-]*:)?';
const ROW_START = new RegExp(`<${NS}row(?=[\\s/>])`, 'g');
const ROW_END = new RegExp(`</${NS}row\\s*>`, 'g');
const CELL_G = new RegExp(`<${NS}c(?=[\\s/>])([^>]*?)(?:/>|>([\\s\\S]*?)</${NS}c\\s*>)`, 'g');
const V_RE = new RegExp(`<${NS}v(?=[\\s/>])[^>]*?(?:/>|>([\\s\\S]*?)</${NS}v\\s*>)`);
const IS_RE = new RegExp(`<${NS}is(?=[\\s/>])[^>]*?(?:/>|>([\\s\\S]*?)</${NS}is\\s*>)`);
const SI_G = new RegExp(`<${NS}si(?=[\\s/>])[^>]*?(?:/>|>([\\s\\S]*?)</${NS}si\\s*>)`, 'g');
const RPH_G = new RegExp(`<${NS}rPh(?=[\\s/>])[^>]*?(?:/>|>[\\s\\S]*?</${NS}rPh\\s*>)`, 'g');
const T_G = new RegExp(`<${NS}t(?=[\\s/>])[^>]*?(?:/>|>([\\s\\S]*?)</${NS}t\\s*>)`, 'g');
const SHEET_G = new RegExp(`<${NS}sheet(?=[\\s/>])([^>]*)>`, 'g');
const REL_G = new RegExp(`<${NS}Relationship(?=[\\s/>])([^>]*)>`, 'g');
const ATTR_G = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

const ENTITY_G = /&(#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos);/g;
const NAMED_ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** Decodes XML entities in one pass, so "&amp;lt;" becomes "&lt;" and not "<". */
function decodeXml(text: string): string {
  if (!text.includes('&')) return text;
  return text.replace(ENTITY_G, (_match, body: string) => {
    if (body.charCodeAt(0) !== 35 /* # */) return NAMED_ENTITIES[body] ?? '';
    const hex = body.charCodeAt(1) === 120 /* x */;
    const cp = hex ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
    const valid = cp > 0 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff);
    return valid ? String.fromCodePoint(cp) : '�';
  });
}

/** Text of an element body that may hold rich-text runs: phonetic runs dropped, <t> texts joined. */
function textOf(xml: string): string {
  const plain = xml.includes('<') ? xml.replace(RPH_G, '') : xml;
  let text = '';
  for (const m of plain.matchAll(T_G)) text += m[1] ?? '';
  return decodeXml(text);
}

function parseAttributes(source: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of source.matchAll(ATTR_G)) {
    const name = m[1] ?? '';
    const key = name.slice(name.lastIndexOf(':') + 1);
    out[key] ??= decodeXml(m[2] ?? m[3] ?? '');
  }
  return out;
}

function u16(view: DataView, at: number): number {
  return view.getUint16(at, true);
}

function u32(view: DataView, at: number): number {
  return view.getUint32(at, true);
}

interface ZipItem {
  name: string;
  method: number;
  compSize: number;
  size: number;
  offset: number;
}

function readCentralDirectory(bytes: Uint8Array): Map<string, ZipItem> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 22) throw new XlsxError('xlsx_invalid', 'file too small to be a zip archive');

  let eocd = -1;
  const floor = Math.max(0, bytes.length - 22 - 0xffff);
  for (let i = bytes.length - 22; i >= floor; i--) {
    if (u32(view, i) === EOCD_SIG) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new XlsxError('xlsx_invalid', 'no zip end of central directory');
  if (eocd >= 20 && u32(view, eocd - 20) === ZIP64_LOCATOR_SIG) {
    throw new XlsxError('xlsx_invalid', 'zip64 archives are not supported');
  }

  const count = u16(view, eocd + 10);
  const cdSize = u32(view, eocd + 12);
  const cdOffset = u32(view, eocd + 16);
  if (count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    throw new XlsxError('xlsx_invalid', 'zip64 archives are not supported');
  }
  if (cdOffset + cdSize > bytes.length) throw new XlsxError('xlsx_invalid', 'central directory out of range');

  const items = new Map<string, ZipItem>();
  let p = cdOffset;
  for (let i = 0; i < count; i++) {
    if (p + 46 > bytes.length || u32(view, p) !== CD_SIG) {
      throw new XlsxError('xlsx_invalid', 'bad central directory entry');
    }
    const flags = u16(view, p + 8);
    const sizes = [u32(view, p + 20), u32(view, p + 24), u32(view, p + 42)];
    if (sizes.includes(0xffffffff)) throw new XlsxError('xlsx_invalid', 'zip64 archives are not supported');
    const nameLength = u16(view, p + 28);
    const extraLength = u16(view, p + 30);
    const commentLength = u16(view, p + 32);
    if (p + 46 + nameLength > bytes.length) throw new XlsxError('xlsx_invalid', 'entry name out of range');
    if (flags & 0x1) throw new XlsxError('xlsx_encrypted', 'encrypted zip entries are not supported');

    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLength)).replace(/^\/+/, '');
    if (!items.has(name)) {
      items.set(name, {
        name,
        method: u16(view, p + 10),
        compSize: u32(view, p + 20),
        size: u32(view, p + 24),
        offset: u32(view, p + 42),
      });
    }
    p += 46 + nameLength + extraLength + commentLength;
  }
  return items;
}

/** Compressed bytes of one entry, located through its local file header. */
function entryBytes(bytes: Uint8Array, item: ZipItem): Uint8Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (item.offset + 30 > bytes.length || u32(view, item.offset) !== LOCAL_SIG) {
    throw new XlsxError('xlsx_invalid', `bad local header for ${item.name}`);
  }
  const start = item.offset + 30 + u16(view, item.offset + 26) + u16(view, item.offset + 28);
  const end = start + item.compSize;
  if (end > bytes.length) throw new XlsxError('xlsx_invalid', `entry ${item.name} out of range`);
  return bytes.subarray(start, end);
}

function sliceStream(data: Uint8Array): ReadableStream<Uint8Array> {
  let pos = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (pos >= data.length) {
        controller.close();
        return;
      }
      const end = Math.min(pos + INPUT_CHUNK, data.length);
      controller.enqueue(data.subarray(pos, end));
      pos = end;
    },
  });
}

function countBytes(limit: number): TransformStream<Uint8Array, Uint8Array> {
  let total = 0;
  return new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      total += chunk.byteLength;
      if (total > limit) throw new XlsxError('xlsx_too_large', `more than ${limit} bytes after decompression`);
      controller.enqueue(chunk);
    },
  });
}

/**
 * Streams one zip entry as text. `onText` returns false to stop: the reader is then cancelled,
 * which also stops the inflater, so the rest of the entry is never decompressed.
 */
async function forEachText(
  bytes: Uint8Array,
  item: ZipItem,
  limit: number,
  onText: (text: string) => boolean,
): Promise<void> {
  let source = sliceStream(entryBytes(bytes, item));
  if (item.method === 8) {
    // Typing: the DOM lib declares these streams with BufferSource input, which is the same bytes.
    const inflater = new DecompressionStream('deflate-raw') as unknown as TransformStream<Uint8Array, Uint8Array>;
    source = source.pipeThrough(inflater);
  } else if (item.method !== 0) {
    throw new XlsxError('xlsx_invalid', `unsupported compression method ${item.method}`);
  }
  const decoder = new TextDecoderStream() as unknown as TransformStream<Uint8Array, string>;
  const reader = source.pipeThrough(countBytes(limit)).pipeThrough(decoder).getReader();
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) return;
      if (!onText(next.value)) return;
    }
  } catch (error) {
    if (error instanceof XlsxError) throw error;
    throw new XlsxError('xlsx_invalid', `${item.name} is corrupt`);
  } finally {
    reader.cancel().catch(() => undefined);
  }
}

async function readPartText(bytes: Uint8Array, item: ZipItem, limit: number): Promise<string> {
  // Declared sizes can lie, so the streamed count is the real check; this only rejects early when they agree.
  if (item.size > limit) throw new XlsxError('xlsx_too_large', `${item.name} is larger than ${limit} bytes`);
  let text = '';
  await forEachText(bytes, item, limit, (chunk) => {
    text += chunk;
    return true;
  });
  return text;
}

function colIndex(letters: string): number {
  let n = 0;
  for (let i = 0; i < letters.length; i++) {
    n = n * 26 + (letters.charCodeAt(i) - 64);
    if (n > MAX_COLUMNS) throw new XlsxError('xlsx_invalid', 'column index out of range');
  }
  return n;
}

function cellValue(type: string | undefined, body: string, shared: readonly string[]): string {
  const vMatch = V_RE.exec(body);
  const v = vMatch ? (vMatch[1] ?? '') : '';
  switch (type) {
    case 's': {
      const index = Number(v);
      return Number.isInteger(index) && index >= 0 ? (shared[index] ?? '') : '';
    }
    case 'inlineStr': {
      const is = IS_RE.exec(body);
      return is ? textOf(is[1] ?? '') : '';
    }
    case 'str':
      return decodeXml(v);
    case 'b': {
      const flag = v.trim();
      return flag === '1' || flag.toLowerCase() === 'true' ? 'TRUE' : 'FALSE';
    }
    case 'e':
      return '';
    default:
      // 'n' and untyped cells keep the raw <v> text, except exponent notation ("6.64376688E8"), which is
      // written out in full. Done on the digits, not through a float, so nothing is rounded.
      return expandExponent(decodeXml(v));
  }
}

/** "6.64376688E8" becomes "664376688", "1.5E-3" becomes "0.0015". Anything that is not exponent notation is returned as is. */
export function expandExponent(text: string): string {
  const m = /^\s*([+-]?)(\d+)(?:\.(\d+))?[eE]([+-]?\d+)\s*$/.exec(text);
  if (!m) return text;
  const [, sign = '', whole = '', frac = '', exp = '0'] = m;
  const shift = Number(exp);
  if (!Number.isInteger(shift) || Math.abs(shift) > 60) return text;
  const digits = whole + frac;
  const point = whole.length + shift;
  let out: string;
  if (point >= digits.length) out = digits + '0'.repeat(point - digits.length);
  else if (point <= 0) out = `0.${'0'.repeat(-point)}${digits}`;
  else out = `${digits.slice(0, point)}.${digits.slice(point)}`;
  if (out.includes('.')) out = out.replace(/0+$/, '').replace(/\.$/, '');
  out = out.replace(/^0+(?=\d)/, '');
  return `${sign === '-' ? '-' : ''}${out}`;
}

interface ParsedRow {
  values: Map<number, string>;
  filled: boolean;
  width: number;
}

function parseRow(xml: string, shared: readonly string[]): ParsedRow {
  const values = new Map<number, string>();
  let filled = false;
  let width = 0;
  let previous = 0;
  for (const m of xml.matchAll(CELL_G)) {
    const attrs = parseAttributes(m[1] ?? '');
    let index: number;
    if (attrs.r) {
      const letters = /^([A-Za-z]+)/.exec(attrs.r);
      if (!letters) throw new XlsxError('xlsx_invalid', `bad cell reference ${attrs.r}`);
      index = colIndex(letters[1]!.toUpperCase());
    } else {
      index = previous + 1;
    }
    previous = index;
    const value = cellValue(attrs.t, m[2] ?? '', shared);
    // Only non-blank cells count, so styled empty cells far to the right do not widen the row.
    if (value.trim() === '') continue;
    filled = true;
    values.set(index, value);
    if (index > width) width = index;
  }
  return { values, filled, width };
}

async function readSharedStrings(bytes: Uint8Array, item: ZipItem, limit: number): Promise<string[]> {
  const xml = await readPartText(bytes, item, limit);
  const out: string[] = [];
  for (const m of xml.matchAll(SI_G)) out.push(textOf(m[1] ?? ''));
  return out;
}

async function readSheetRows(
  bytes: Uint8Array,
  item: ZipItem,
  shared: readonly string[],
  limit: number,
  maxRows: number,
  stopAfterEmpty: number,
): Promise<string[][]> {
  const parsed: ParsedRow[] = [];
  let pending = '';
  let emptyStreak = 0;
  let width = 0;

  await forEachText(bytes, item, limit, (chunk) => {
    pending += chunk;
    let pos = 0;
    let keep = 0;
    let stop = false;
    for (;;) {
      ROW_START.lastIndex = pos;
      const start = ROW_START.exec(pending);
      if (!start) {
        keep = Math.max(pos, pending.length - TAIL_KEEP);
        break;
      }
      const startAt = start.index;
      const tagEnd = pending.indexOf('>', startAt);
      if (tagEnd < 0) {
        keep = startAt;
        break;
      }
      let end: number;
      if (pending.charCodeAt(tagEnd - 1) === 47 /* / */) {
        end = tagEnd + 1;
      } else {
        ROW_END.lastIndex = tagEnd;
        const close = ROW_END.exec(pending);
        if (!close) {
          keep = startAt;
          break;
        }
        end = close.index + close[0].length;
      }

      const row = parseRow(pending.slice(startAt, end), shared);
      pos = end;
      keep = pos;
      if (row.filled) {
        parsed.push(row);
        emptyStreak = 0;
        if (row.width > width) width = row.width;
        if (parsed.length >= maxRows) {
          stop = true;
          break;
        }
      } else if (parsed.length > 0 && ++emptyStreak >= stopAfterEmpty) {
        stop = true;
        break;
      }
    }
    if (stop) return false;
    pending = pending.slice(keep);
    if (pending.length > MAX_PENDING_CHARS) throw new XlsxError('xlsx_invalid', 'row element too large');
    return true;
  });

  return parsed.map((row) => {
    const cells: string[] = new Array<string>(width).fill('');
    for (const [index, value] of row.values) cells[index - 1] = value;
    return cells;
  });
}

const OLE_MAGIC = [0xd0, 0xcf, 0x11, 0xe0];
const ENCRYPTED_PACKAGE_UTF16 = Array.from('EncryptedPackage', (c) => [c.charCodeAt(0), 0]).flat();

function startsWith(bytes: Uint8Array, magic: readonly number[]): boolean {
  return magic.every((b, i) => bytes[i] === b);
}

/** Password-protected .xlsx files are OLE containers that hold an "EncryptedPackage" stream. */
function hasEncryptedPackage(bytes: Uint8Array): boolean {
  const first = ENCRYPTED_PACKAGE_UTF16[0]!;
  const last = bytes.length - ENCRYPTED_PACKAGE_UTF16.length;
  for (let i = 0; i <= last; i++) {
    if (bytes[i] !== first) continue;
    let match = true;
    for (let j = 1; j < ENCRYPTED_PACKAGE_UTF16.length; j++) {
      if (bytes[i + j] !== ENCRYPTED_PACKAGE_UTF16[j]) {
        match = false;
        break;
      }
    }
    if (match) return true;
  }
  return false;
}

function resolveSheet(names: readonly string[], selector: number | string | undefined): number {
  if (names.length === 0) throw new XlsxError('xlsx_empty', 'workbook has no sheets');
  if (selector === undefined) return 0;
  if (typeof selector === 'number') {
    if (Number.isInteger(selector) && selector >= 0 && selector < names.length) return selector;
    throw new XlsxError('xlsx_invalid', `sheet index ${selector} does not exist`);
  }
  const index = names.indexOf(selector);
  if (index < 0) throw new XlsxError('xlsx_invalid', `sheet "${selector}" does not exist`);
  return index;
}

/** Reads one sheet of an .xlsx workbook. Accepts raw bytes; the input is treated as untrusted. */
export async function readXlsx(input: Uint8Array | ArrayBuffer, opts: ReadXlsxOptions = {}): Promise<XlsxTable> {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const maxRows = Math.max(1, Math.floor(opts.maxRows ?? DEFAULT_MAX_ROWS));
  const stopAfterEmpty = Math.max(1, Math.floor(opts.stopAfterEmptyRows ?? DEFAULT_STOP_EMPTY));
  const partLimit = opts.maxUncompressedBytes ?? PART_LIMIT;
  const sheetLimit = opts.maxUncompressedBytes ?? SHEET_LIMIT;

  if (startsWith(bytes, OLE_MAGIC)) {
    if (hasEncryptedPackage(bytes)) throw new XlsxError('xlsx_encrypted', 'password-protected workbook');
    throw new XlsxError('xlsx_unsupported_xls', 'legacy .xls workbooks are not supported; save as .xlsx');
  }

  const entries = readCentralDirectory(bytes);
  const workbookItem = entries.get('xl/workbook.xml');
  const relsItem = entries.get('xl/_rels/workbook.xml.rels');
  if (!workbookItem || !relsItem) throw new XlsxError('xlsx_invalid', 'missing workbook parts');

  const workbookXml = await readPartText(bytes, workbookItem, partLimit);
  const sheetDefs: { name: string; rid: string }[] = [];
  for (const m of workbookXml.matchAll(SHEET_G)) {
    const attrs = parseAttributes(m[1] ?? '');
    sheetDefs.push({ name: attrs.name ?? '', rid: attrs.id ?? '' });
  }
  const names = sheetDefs.map((s) => s.name);
  const index = resolveSheet(names, opts.sheet);
  const def = sheetDefs[index]!;

  const relsXml = await readPartText(bytes, relsItem, partLimit);
  let target: string | undefined;
  for (const m of relsXml.matchAll(REL_G)) {
    const attrs = parseAttributes(m[1] ?? '');
    if (attrs.Id === def.rid) target = attrs.Target;
  }
  if (!target) throw new XlsxError('xlsx_invalid', `no relationship for sheet "${def.name}"`);
  const sheetPath = target.startsWith('/') ? target.slice(1) : `xl/${target}`;
  const sheetItem = entries.get(sheetPath);
  if (!sheetItem) throw new XlsxError('xlsx_invalid', `missing ${sheetPath}`);

  const sharedItem = entries.get('xl/sharedStrings.xml');
  const shared = sharedItem ? await readSharedStrings(bytes, sharedItem, partLimit) : [];

  const rows = await readSheetRows(bytes, sheetItem, shared, sheetLimit, maxRows, stopAfterEmpty);
  if (rows.length === 0) throw new XlsxError('xlsx_empty', `sheet "${def.name}" has no data`);
  return { sheets: names, sheet: def.name, rows };
}
