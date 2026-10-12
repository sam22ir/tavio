// Code 128, subset B only (printable ASCII 32 to 126, no FNC or shift codes). Pure: no external library.
// Each symbol is six bar/space widths (1 to 4 modules) that sum to 11 modules. The stop symbol has seven widths.

const PATTERNS: readonly string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232',
];
const START_B = 104;
const STOP = '2331112';
const CHECK_MODULUS = 103;

/** Symbol values for a Code 128 subset B string. Throws when a character is outside printable ASCII. */
export function code128BValues(text: string): number[] {
  const values: number[] = [START_B];
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? -1;
    if (code < 32 || code > 126) throw new RangeError(`Code 128 B cannot encode ${JSON.stringify(ch)}`);
    values.push(code - 32);
  }
  let sum = 0;
  for (let i = 0; i < values.length; i++) sum += values[i]! * (i === 0 ? 1 : i);
  values.push(sum % CHECK_MODULUS);
  return values;
}

/** Bar and space widths for the whole symbol, as a digit string (for example "211214..."). */
export function encodeCode128B(text: string): string {
  const values = code128BValues(text);
  return values.map((v) => PATTERNS[v]).join('') + STOP;
}

export function canEncodeCode128B(text: string): boolean {
  return text.length > 0 && /^[\x20-\x7e]+$/.test(text);
}

/** Module widths of the symbol, bars first (index 0 is a bar). */
export function code128Modules(text: string): number[] {
  return [...encodeCode128B(text)].map((d) => Number(d));
}

function escapeXml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
}

/**
 * Inline SVG of a Code 128 B barcode. `moduleWidth` is in SVG user units, so the SVG scales
 * cleanly in print. The quiet zone is ten modules on each side.
 */
export function code128Svg(text: string, opts: { height?: number; moduleWidth?: number; label?: string } = {}): string {
  const height = opts.height ?? 40;
  const quiet = 10;
  const widths = code128Modules(text);
  const total = widths.reduce((a, b) => a + b, 0) + quiet * 2;
  let x = quiet;
  const bars: string[] = [];
  widths.forEach((w, i) => {
    if (i % 2 === 0) bars.push(`<rect x="${x}" y="0" width="${w}" height="100" />`);
    x += w;
  });
  const label = opts.label ? `<title>${escapeXml(opts.label)}</title>` : '';
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${height}" ` +
    `preserveAspectRatio="none" role="img" aria-label="${escapeXml(text)}" width="100%" height="100%">` +
    label +
    `<g fill="#000" transform="scale(1 ${height / 100})">${bars.join('')}</g></svg>`
  );
}
