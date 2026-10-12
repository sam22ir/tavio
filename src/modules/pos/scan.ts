// Barcode scanner input. A keyboard-wedge scanner types the code in a fast burst and ends with Enter.
// Pure functions only: the UI feeds it key timestamps and the raw input value.

/** Largest gap between two keystrokes of one scan. Human typing is slower than this. */
export const SCAN_MAX_GAP_MS = 60;
/** Fewest fast keystrokes that count as a scan (gaps, so a code of 3 characters plus Enter). */
export const SCAN_MIN_GAPS = 3;

/**
 * True when the trailing keystrokes form a fast burst that ends with Enter.
 * `times` holds the timestamps (ms) of the printable keys in order, then the Enter key last.
 */
export function isScanEntry(times: readonly number[]): boolean {
  if (times.length < 2) return false;
  let gaps = 0;
  for (let i = times.length - 1; i > 0; i--) {
    const current = times[i];
    const previous = times[i - 1];
    if (current === undefined || previous === undefined) break;
    if (current - previous > SCAN_MAX_GAP_MS) break;
    gaps++;
  }
  return gaps >= SCAN_MIN_GAPS;
}

export interface ParsedScan {
  /** Whole number of units from the "3*" prefix, 1 when there is no prefix. */
  quantity: number;
  code: string;
}

const PREFIX = /^(\d{1,3})\*(.+)$/;

/**
 * Splits a scanned or typed value into an optional quantity prefix and the code.
 * "3*6111234" -> quantity 3, code "6111234". "6111234" -> quantity 1. A zero prefix is not a quantity,
 * so "0*6111" keeps the whole value as the code.
 */
export function parseScan(raw: string): ParsedScan {
  const value = raw.trim();
  const match = PREFIX.exec(value);
  if (match) {
    const quantity = Number(match[1]);
    if (quantity > 0) return { quantity, code: (match[2] ?? '').trim() };
  }
  return { quantity: 1, code: value };
}
