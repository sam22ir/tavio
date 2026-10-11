// Normalised keys used by the duplicate matcher and the import skip logic.
// Pure functions: no database, no I/O.

/** Digits-only national form of an Algerian phone: "+213 555 12 34 56", "00213555123456" and "0555123456" all give "555123456". */
export function phoneMatchKey(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('00213')) digits = digits.slice(5);
  else if (digits.startsWith('213') && digits.length >= 12) digits = digits.slice(3);
  if (digits.startsWith('0')) digits = digits.slice(1);
  return digits.length >= 6 ? digits : null;
}

/** Trimmed, lowercased, lowercase email. Null when empty. */
export function emailMatchKey(raw: string | null | undefined): string | null {
  const v = raw?.trim().toLowerCase();
  return v ? v : null;
}

/** Tax identifiers compared without spaces, dashes or slashes. */
export function taxIdMatchKey(raw: string | null | undefined): string | null {
  const v = raw?.replace(/[\s\-/.]/g, '').toUpperCase();
  return v ? v : null;
}

/**
 * Name key: NFKC, lowercase, diacritics removed for Latin text, punctuation to spaces.
 * Arabic letters are kept as typed (no transliteration).
 */
export function nameTokens(raw: string | null | undefined): string[] {
  if (!raw) return [];
  return raw
    .normalize('NFKC')
    .toLowerCase()
    // Diacritics are stripped from Latin runs only, so Arabic letters keep their marks.
    .replace(/\p{Script=Latin}+/gu, (run) => run.normalize('NFD').replace(/\p{M}/gu, ''))
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(' ')
    .filter((t) => t.length > 0);
}

/** Jaccard overlap of two name token sets, 0 to 1. Empty input gives 0. */
export function tokenOverlap(a: readonly string[], b: readonly string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let common = 0;
  for (const t of setA) if (setB.has(t)) common += 1;
  const union = setA.size + setB.size - common;
  return union === 0 ? 0 : common / union;
}
