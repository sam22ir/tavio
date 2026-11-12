import { and, asc, eq, gte, inArray, lt, or, sql } from 'drizzle-orm';
import type { Ctx } from '@/core/ctx';
import { outbox } from '@/core/db/schema';
import type { Db } from '@/core/db/types';
import { leaseUntil } from '@/core/lease';

export interface DomainEvent<P = unknown> { name: string; payload: P }
export interface OutboxRow { id: string; companyId: string; eventName: string; payload: unknown; attempts: number }
export type EventHandler = (ctx: Ctx, event: DomainEvent) => Promise<void>;

const MAX_ATTEMPTS = 5;

const handlers = new Map<string, EventHandler[]>();

/** Registers a synchronous in-transaction handler. */
export function on(name: string, handler: EventHandler): void {
  const list = handlers.get(name);
  if (list) list.push(handler);
  else handlers.set(name, [handler]);
}

/** Runs sync handlers in ctx.tx, then writes an outbox row for async consumers. */
export async function emit(ctx: Ctx, event: DomainEvent): Promise<void> {
  for (const handler of handlers.get(event.name) ?? []) {
    await handler(ctx, event);
  }
  await ctx.tx.insert(outbox).values({
    companyId: ctx.companyId,
    createdBy: ctx.userId,
    eventType: event.name,
    payload: event.payload as object,
    status: 'pending',
  });
}

/**
 * Claims up to `limit` pending outbox rows with a lease, runs handle outside any transaction, then records the result.
 *
 * 1. Claim (short, autocommit): rows that are pending, or processing with an expired lease, become processing with
 *    a fresh lease, and attempts goes up by one. A row that is only reachable because its lease expired and has
 *    already used MAX_ATTEMPTS is marked failed instead (every earlier worker died on it).
 * 2. Handle each row with no transaction or row lock held, so a slow webhook never pins a connection.
 * 3. Record (short, autocommit): done, or last_error and back to pending (failed after MAX_ATTEMPTS).
 *    The write is guarded by status = processing and the attempts value the claim stored, so a worker whose lease
 *    expired and whose row was claimed again cannot overwrite the newer attempt.
 *
 * Delivery is at least once: a crash between the call and the record write repeats the call after the lease expires.
 * A handler error is recorded on the row and does not affect the rest of the batch.
 * `row.attempts` passed to handle is the number of earlier attempts, as before.
 * Returns the number of rows marked done.
 */
export async function drainOutbox(
  db: Db,
  handle: (row: OutboxRow) => Promise<void>,
  limit = 10,
  now: Date = new Date(),
): Promise<number> {
  const claimed = await claimOutbox(db, limit, now);

  let done = 0;
  for (const row of claimed) {
    try {
      await handle({
        id: row.id,
        companyId: row.companyId,
        eventName: row.eventType,
        payload: row.payload,
        attempts: row.attempts - 1,
      });
      const marked = await db
        .update(outbox)
        .set({ status: 'done', processedAt: sql`now()`, updatedAt: sql`now()`, lockedUntil: null })
        .where(claimedRow(row))
        .returning({ id: outbox.id });
      if (marked.length > 0) done += 1;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await db
        .update(outbox)
        .set({
          lastError: message,
          status: row.attempts >= MAX_ATTEMPTS ? 'failed' : 'pending',
          lockedUntil: null,
          updatedAt: sql`now()`,
        })
        .where(claimedRow(row));
    }
  }
  return done;
}

// Matches the row only while this worker's claim is still the current one.
function claimedRow(row: { id: string; attempts: number }) {
  return and(eq(outbox.id, row.id), eq(outbox.status, 'processing'), eq(outbox.attempts, row.attempts));
}

/** Claim step of drainOutbox. Exported for tests. Returns the claimed rows oldest first. */
export async function claimOutbox(db: Db, limit: number, now: Date) {
  const expired = and(eq(outbox.status, 'processing'), lt(outbox.lockedUntil, now));
  // Rows whose lease expired after the last allowed attempt: every worker died on them, so stop retrying.
  await db
    .update(outbox)
    .set({ status: 'failed', lockedUntil: null, lastError: 'lease expired after the last attempt', updatedAt: sql`now()` })
    .where(and(expired, gte(outbox.attempts, MAX_ATTEMPTS)));

  const rows = await db
    .update(outbox)
    .set({
      status: 'processing',
      lockedUntil: leaseUntil(now),
      attempts: sql`${outbox.attempts} + 1`,
      updatedAt: sql`now()`,
    })
    .where(
      inArray(
        outbox.id,
        db
          .select({ id: outbox.id })
          .from(outbox)
          .where(or(eq(outbox.status, 'pending'), expired))
          .orderBy(asc(outbox.createdAt))
          .limit(limit)
          .for('update', { skipLocked: true }),
      ),
    )
    .returning();
  return rows.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
}
