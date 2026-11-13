import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { loadDevEnv } from '../env/load-dev-env';
import { getDb } from '../db/client';
import { outbox, users } from '../db/schema';
import type { Ctx } from '../ctx';
import type { Db, Tx } from '../db/types';
import { claimOutbox, drainOutbox, emit, on } from './index';

loadDevEnv();

const ROLLBACK = new Error('rollback');

// Runs fn inside a transaction that is always rolled back, so no rows or changes persist in the shared DB.
// Other pending outbox rows are marked done inside that transaction so drain only sees this test's rows.
async function withRollback(fn: (tx: Tx) => Promise<void>): Promise<void> {
  const db = getDb();
  await db.transaction(async (tx) => {
    await tx.execute(sql`update outbox set status = 'done' where status in ('pending', 'processing')`);
    await fn(tx);
    throw ROLLBACK;
  }).catch((err) => {
    if (err !== ROLLBACK) throw err;
  });
}

// outbox.created_by references users, so each test inserts a real user inside its rolled-back transaction.
async function ctxFor(tx: Tx, companyId: string): Promise<Ctx> {
  const userId = randomUUID();
  await tx.insert(users).values({ id: userId, name: 'Outbox Test', email: `outbox-${userId}@example.test` });
  return { userId, companyId,
  dealerId: null, perms: new Set<string>(), locale: 'en', tx };
}

async function rowFor(tx: Tx, companyId: string) {
  const [row] = await tx.select().from(outbox).where(eq(outbox.companyId, companyId));
  if (!row) throw new Error('outbox row missing');
  return row;
}

// drain runs on a nested transaction (savepoint) of the test transaction.
const asDb = (tx: Tx) => tx as unknown as Db;

describe('outbox', () => {
  it('emit writes a pending row and drain marks it done', async () => {
    const companyId = randomUUID();
    await withRollback(async (tx) => {
      on('test.outbox.int', async () => undefined);
      await emit(await ctxFor(tx, companyId), { name: 'test.outbox.int', payload: { ok: true } });

      const seen: string[] = [];
      // The outbox is shared by every company: a large batch keeps leftover pending rows from other runs
      // from pushing this test's row out of the claimed set.
      const processed = await drainOutbox(asDb(tx), async (row) => {
        if (row.companyId === companyId) seen.push(row.eventName);
      }, 1000);

      expect(processed).toBeGreaterThanOrEqual(1);
      expect(seen).toEqual(['test.outbox.int']);
      const row = await rowFor(tx, companyId);
      expect(row.status).toBe('done');
      expect(row.processedAt).not.toBeNull();
    });
  });

  it('a failing handler increments attempts, stores last_error, and fails after 5 attempts', async () => {
    const companyId = randomUUID();
    await withRollback(async (tx) => {
      await emit(await ctxFor(tx, companyId), { name: 'test.outbox.int', payload: {} });
      const failing = async () => { throw new Error('send failed'); };

      for (let i = 1; i <= 4; i++) {
        await drainOutbox(asDb(tx), failing);
        const row = await rowFor(tx, companyId);
        expect(row.attempts).toBe(i);
        expect(row.lastError).toBe('send failed');
        expect(row.status).toBe('pending');
      }
      await drainOutbox(asDb(tx), failing);
      const row = await rowFor(tx, companyId);
      expect(row.attempts).toBe(5);
      expect(row.status).toBe('failed');
    });
  });
  describe('lease', () => {
    const MIN = 60_000;

    it('claims a pending row as processing with a lease and counts the attempt', async () => {
      const companyId = randomUUID();
      await withRollback(async (tx) => {
        await emit(await ctxFor(tx, companyId), { name: 'test.outbox.lease', payload: {} });
        const now = new Date();
        const claimed = await claimOutbox(asDb(tx), 1000, now);
        const mine = claimed.filter((r) => r.companyId === companyId);
        expect(mine).toHaveLength(1);
        const row = await rowFor(tx, companyId);
        expect(row.status).toBe('processing');
        expect(row.attempts).toBe(1);
        expect(row.lockedUntil && row.lockedUntil.getTime()).toBeGreaterThan(now.getTime());
      });
    });

    it('does not claim a row whose lease is still live, and reclaims it once the lease expires', async () => {
      const companyId = randomUUID();
      await withRollback(async (tx) => {
        await emit(await ctxFor(tx, companyId), { name: 'test.outbox.lease', payload: {} });
        const t0 = new Date();
        await claimOutbox(asDb(tx), 1000, t0);

        const during = await claimOutbox(asDb(tx), 1000, new Date(t0.getTime() + MIN));
        expect(during.filter((r) => r.companyId === companyId)).toHaveLength(0);

        const after = await claimOutbox(asDb(tx), 1000, new Date(t0.getTime() + 60 * MIN));
        expect(after.filter((r) => r.companyId === companyId)).toHaveLength(1);
        const row = await rowFor(tx, companyId);
        expect(row.status).toBe('processing');
        expect(row.attempts).toBe(2);
      });
    });

    it('marks a row failed instead of reclaiming it when every allowed attempt crashed', async () => {
      const companyId = randomUUID();
      await withRollback(async (tx) => {
        await emit(await ctxFor(tx, companyId), { name: 'test.outbox.lease', payload: {} });
        const row = await rowFor(tx, companyId);
        await tx
          .update(outbox)
          .set({ status: 'processing', attempts: 5, lockedUntil: new Date(Date.now() - MIN) })
          .where(eq(outbox.id, row.id));

        const claimed = await claimOutbox(asDb(tx), 1000, new Date());
        expect(claimed.filter((r) => r.companyId === companyId)).toHaveLength(0);
        const after = await rowFor(tx, companyId);
        expect(after.status).toBe('failed');
        expect(after.lockedUntil).toBeNull();
      });
    });

    it('a stale worker cannot overwrite a row that was claimed again', async () => {
      const companyId = randomUUID();
      await withRollback(async (tx) => {
        await emit(await ctxFor(tx, companyId), { name: 'test.outbox.lease', payload: {} });
        const t0 = new Date();
        let reclaimed = false;
        // While the handler runs its lease "expires" and a second worker claims the row.
        await drainOutbox(asDb(tx), async (row) => {
          if (row.companyId !== companyId) return;
          await claimOutbox(asDb(tx), 1000, new Date(t0.getTime() + 60 * MIN));
          reclaimed = true;
        }, 1000, t0);
        expect(reclaimed).toBe(true);
        const row = await rowFor(tx, companyId);
        // The first worker's done write matched nothing: the newer claim still owns the row.
        expect(row.status).toBe('processing');
        expect(row.attempts).toBe(2);
      });
    });

    it('runs the handler with no transaction row lock: the row is processing, not locked, while it runs', async () => {
      const companyId = randomUUID();
      await withRollback(async (tx) => {
        await emit(await ctxFor(tx, companyId), { name: 'test.outbox.lease', payload: {} });
        let seen: string | undefined;
        await drainOutbox(asDb(tx), async (row) => {
          if (row.companyId !== companyId) return;
          seen = (await rowFor(tx, companyId)).status;
        }, 1000);
        expect(seen).toBe('processing');
        expect((await rowFor(tx, companyId)).status).toBe('done');
      });
    });
  });
});
