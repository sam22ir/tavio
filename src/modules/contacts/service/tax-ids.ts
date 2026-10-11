// Algerian tax identifier format checks. Warnings only: a failed check is shown as "à vérifier" and never blocks a save,
// except the exact NIF or RC duplicate, which the duplicate matcher handles.

export type TaxIdKind = 'nif' | 'nis' | 'rc' | 'ai';

export type TaxIdCheck = { ok: true } | { ok: false; reason: 'format' | 'wilaya' };

const DIGITS_15 = /^\d{15}$/;
const DIGITS_11 = /^\d{11}$/;
// Lenient RC: wilaya (2 digits), year (2 or 4 digits), sequence (4+ digits), optional letter suffix.
// Separators (space, dash, slash) are removed before matching.
const RC_RE = /^(\d{2})(\d{2}|\d{4})([A-Z]?)(\d{4,})([A-Z]?)(\d{0,3})$/;

function compact(raw: string): string {
  return raw.replace(/[\s\-/.]/g, '').toUpperCase();
}

/** Returns ok for an empty value: a missing optional ID is not an error. */
export function checkTaxId(kind: TaxIdKind, raw: string | null | undefined): TaxIdCheck {
  if (!raw || raw.trim() === '') return { ok: true };
  const v = compact(raw);
  switch (kind) {
    case 'nif':
    case 'nis':
      return DIGITS_15.test(v) ? { ok: true } : { ok: false, reason: 'format' };
    case 'ai':
      return DIGITS_11.test(v) ? { ok: true } : { ok: false, reason: 'format' };
    case 'rc': {
      const m = RC_RE.exec(v);
      if (!m) return { ok: false, reason: 'format' };
      const wilaya = Number(m[1]);
      return wilaya >= 1 && wilaya <= 58 ? { ok: true } : { ok: false, reason: 'wilaya' };
    }
  }
}

/** True when the value should show the "à vérifier" warning. */
export function needsTaxIdReview(kind: TaxIdKind, raw: string | null | undefined): boolean {
  return !checkTaxId(kind, raw).ok;
}
