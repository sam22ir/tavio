/** Pure helpers for handing a batch of leads out to several people. Client-safe: no database imports. */

/**
 * Round-robin: lead i goes to slot i mod k. With n leads and k slots the first n mod k slots get one more,
 * so the split is as even as it can be.
 */
export function splitEvenly(n: number, k: number): number[] {
  if (k <= 0) return [];
  return Array.from({ length: k }, (_, i) => Math.floor(n / k) + (i < n % k ? 1 : 0));
}

/** Splits n leads by relative shares (largest remainder), so the counts always add up to n. */
export function splitByShares(n: number, shares: readonly number[]): number[] {
  const sum = shares.reduce((a, b) => a + b, 0);
  if (shares.length === 0 || sum <= 0) return shares.map(() => 0);
  const raw = shares.map((s) => (n * s) / sum);
  const counts = raw.map(Math.floor);
  let left = n - counts.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => ({ i, frac: r - Math.floor(r) })).sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    counts[i]!++;
    left--;
  }
  return counts;
}

/** Which slot each lead goes to, given how many each slot gets: everyone's leads are spread through the list. */
export function dealOut(counts: readonly number[]): number[] {
  const remaining = [...counts];
  const total = counts.reduce((a, b) => a + b, 0);
  const out: number[] = [];
  for (let n = 0; n < total; n++) {
    let best = -1;
    let bestRatio = -1;
    for (let i = 0; i < remaining.length; i++) {
      if (remaining[i]! <= 0) continue;
      const ratio = remaining[i]! / counts[i]!;
      if (ratio > bestRatio) {
        best = i;
        bestRatio = ratio;
      }
    }
    out.push(best);
    remaining[best]!--;
  }
  return out;
}

export interface SplitSlot {
  key: string;
  name: string;
}

/**
 * The people a set of targets (`user:<id>` / `team:<id>`) hands leads to, in the same order and with the same keys
 * the server uses: a team is spread over its members, an empty team stands for itself, and nobody appears twice.
 */
export function expandSlots(
  targets: readonly string[],
  members: readonly { userId: string; name: string }[],
  teams: readonly { id: string; name: string; memberIds: string[] }[],
): SplitSlot[] {
  const slots = new Map<string, SplitSlot>();
  const nameOf = new Map(members.map((m) => [m.userId, m.name]));
  for (const target of targets) {
    const [kind, id = ''] = target.split(':');
    if (kind === 'user') {
      slots.set(`u:${id}`, { key: `u:${id}`, name: nameOf.get(id) ?? '' });
    } else if (kind === 'team') {
      const team = teams.find((t) => t.id === id);
      if (!team) continue;
      if (team.memberIds.length === 0) slots.set(`t:${id}`, { key: `t:${id}`, name: team.name });
      for (const userId of team.memberIds) slots.set(`u:${userId}`, { key: `u:${userId}`, name: nameOf.get(userId) ?? '' });
    }
  }
  return [...slots.values()];
}
