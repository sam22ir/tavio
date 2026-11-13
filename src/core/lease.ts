// Pure lease rules shared by the two outbox drains (domain events and outgoing messages). No DB, no IO.
//
// A drain claims rows in a short transaction by stamping a lease (locked_until) and counting the attempt,
// commits, makes the slow HTTP call with no transaction open, then records the result in a second short
// transaction. A worker that dies mid-call leaves its lease to expire, and the row is claimed again.
//
// attempts doubles as a fencing token: every claim increments it, so a stale worker whose lease expired and
// whose row was reclaimed finds attempts changed and its result write matches nothing.

/** Long enough for a full batch of calls that each time out at 10 to 15 seconds, so late rows do not expire mid-run. */
export const LEASE_MS = 15 * 60_000;

export function leaseUntil(now: Date, ms: number = LEASE_MS): Date {
  return new Date(now.getTime() + ms);
}

/** True when nobody holds the row: never leased, or the lease has run out. */
export function isLeaseExpired(lockedUntil: Date | null, now: Date): boolean {
  return lockedUntil === null || lockedUntil.getTime() <= now.getTime();
}

export type ClaimDecision = 'claim' | 'exhausted' | 'skip';

/**
 * What a drain does with a row that is waiting for work.
 * `ready` is whether the row is otherwise due (pending or queued, backoff elapsed).
 * - A live lease means another worker is on it: skip.
 * - A row that already used all its attempts and is only reachable again because its lease expired
 *   crashed its last worker every time: mark it failed instead of sending it again.
 */
export function decideClaim(
  row: { lockedUntil: Date | null; attempts: number },
  opts: { ready: boolean; maxAttempts: number },
  now: Date,
): ClaimDecision {
  if (!opts.ready) return 'skip';
  if (!isLeaseExpired(row.lockedUntil, now)) return 'skip';
  if (row.lockedUntil !== null && row.attempts >= opts.maxAttempts) return 'exhausted';
  return 'claim';
}
