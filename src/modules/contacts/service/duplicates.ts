import {
  emailMatchKey,
  nameTokens,
  phoneMatchKey,
  taxIdMatchKey,
  tokenOverlap,
} from './match-keys';

export type DuplicateReason = 'nif' | 'rc' | 'phone' | 'email' | 'name';

export interface DuplicateCandidate {
  displayName?: string | null;
  phone?: string | null;
  phoneAlt?: string | null;
  email?: string | null;
  nif?: string | null;
  rc?: string | null;
}

export interface DuplicateExisting extends DuplicateCandidate {
  id: string;
}

export interface DuplicateMatch {
  partnerId: string;
  reasons: DuplicateReason[];
  /** True when the NIF or RC is identical. The save must be blocked. */
  blocking: boolean;
}

/** Name overlap at or above this Jaccard score counts as a likely duplicate. */
export const NAME_MATCH_THRESHOLD = 0.6;

/**
 * Finds existing partners that are likely the same as the candidate.
 * Exact NIF or RC matches are blocking. Everything else is a warning.
 * The candidate's own id (edit) is excluded by the caller through `existing`.
 */
export function findDuplicates(
  candidate: DuplicateCandidate,
  existing: readonly DuplicateExisting[],
): DuplicateMatch[] {
  const nif = taxIdMatchKey(candidate.nif);
  const rc = taxIdMatchKey(candidate.rc);
  const phones = new Set(
    [phoneMatchKey(candidate.phone), phoneMatchKey(candidate.phoneAlt)].filter(
      (p): p is string => p !== null,
    ),
  );
  const email = emailMatchKey(candidate.email);
  const tokens = nameTokens(candidate.displayName);

  const matches: DuplicateMatch[] = [];
  for (const row of existing) {
    const reasons: DuplicateReason[] = [];
    if (nif && taxIdMatchKey(row.nif) === nif) reasons.push('nif');
    if (rc && taxIdMatchKey(row.rc) === rc) reasons.push('rc');
    const rowPhones = [phoneMatchKey(row.phone), phoneMatchKey(row.phoneAlt)];
    if (rowPhones.some((p) => p !== null && phones.has(p))) reasons.push('phone');
    if (email && emailMatchKey(row.email) === email) reasons.push('email');
    if (tokenOverlap(tokens, nameTokens(row.displayName)) >= NAME_MATCH_THRESHOLD) reasons.push('name');
    if (reasons.length === 0) continue;
    matches.push({
      partnerId: row.id,
      reasons,
      blocking: reasons.includes('nif') || reasons.includes('rc'),
    });
  }
  return matches;
}
