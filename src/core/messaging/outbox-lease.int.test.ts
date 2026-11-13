import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';
import { loadDevEnv } from '@/core/env/load-dev-env';
import { getDb } from '@/core/db/client';
import { companies, outboundMessages } from '@/core/db/schema';
import type { Db, Tx } from '@/core/db/types';
import { claimMessages, drainMessages } from './outbox';

loadDevEnv();

vi.mock('@opennextjs/cloudflare', () => ({
  getCloudflareContext: () => {
    throw new Error('not on workers');
  },
}));

// Needs migration 0028 (outbound_messages.locked_until). Every test runs in a transaction that is rolled back.
const ROLLBACK = new Error('rollback');
const MIN = 60_000;
const asDb = (tx: Tx) => tx as unknown as Db;

async function withRollback(fn: (tx: Tx, companyId: string) => Promise<void>): Promise<void> {
  await getDb()
    .transaction(async (tx) => {
      // Park every other queued row so the drain only sees this test's rows.
      await tx.execute(sql`update outbound_messages set state = 'manual' where state = 'queued'`);
      const [company] = await tx
        .insert(companies)
        .values({ legalName: 'Lease Test', displayName: 'Lease Test' })
        .returning({ id: companies.id });
      if (!company) throw new Error('company insert failed');
      await fn(tx, company.id);
      throw ROLLBACK;
    })
    .catch((err) => {
      if (err !== ROLLBACK) throw err;
    });
}

async function queued(tx: Tx, companyId: string, availableAt = new Date(Date.now() - MIN)) {
  const [row] = await tx
    .insert(outboundMessages)
    .values({ companyId, channel: 'email', toAddress: 'x@example.test', subject: 'S', bodyHtml: '<p>x</p>', bodyText: 'x', state: 'queued', availableAt })
    .returning();
  if (!row) throw new Error('insert failed');
  return row;
}

const get = async (tx: Tx, id: string) => {
  const [row] = await tx.select().from(outboundMessages).where(eq(outboundMessages.id, id));
  if (!row) throw new Error('row missing');
  return row;
};

describe('message lease', () => {
  it('claims a due row with a lease and counts the attempt; skips it while the lease is live', async () => {
    await withRollback(async (tx, companyId) => {
      const row = await queued(tx, companyId);
      const t0 = new Date();
      const first = await claimMessages(asDb(tx), 100, t0);
      expect(first.map((r) => r.id)).toEqual([row.id]);
      const claimed = await get(tx, row.id);
      expect(claimed.attempts).toBe(1);
      expect(claimed.lockedUntil && claimed.lockedUntil.getTime()).toBeGreaterThan(t0.getTime());
      expect(claimed.state).toBe('queued');

      const during = await claimMessages(asDb(tx), 100, new Date(t0.getTime() + MIN));
      expect(during).toHaveLength(0);
    });
  });

  it('reclaims a row once its lease expired', async () => {
    await withRollback(async (tx, companyId) => {
      const row = await queued(tx, companyId);
      const t0 = new Date();
      await claimMessages(asDb(tx), 100, t0);
      const again = await claimMessages(asDb(tx), 100, new Date(t0.getTime() + 60 * MIN));
      expect(again.map((r) => r.id)).toEqual([row.id]);
      expect((await get(tx, row.id)).attempts).toBe(2);
    });
  });

  it('does not claim a row that is not due yet', async () => {
    await withRollback(async (tx, companyId) => {
      await queued(tx, companyId, new Date(Date.now() + 10 * MIN));
      expect(await claimMessages(asDb(tx), 100, new Date())).toHaveLength(0);
    });
  });

  it('fails a row instead of sending it again when every allowed attempt crashed', async () => {
    await withRollback(async (tx, companyId) => {
      const row = await queued(tx, companyId);
      await tx
        .update(outboundMessages)
        .set({ attempts: 5, lockedUntil: new Date(Date.now() - MIN) })
        .where(eq(outboundMessages.id, row.id));
      expect(await claimMessages(asDb(tx), 100, new Date())).toHaveLength(0);
      const after = await get(tx, row.id);
      expect(after.state).toBe('failed');
      expect(after.lockedUntil).toBeNull();
    });
  });

  it('records a send with no lease left, and keeps the retry backoff on failure', async () => {
    vi.stubEnv('RESEND_API_KEY', 're_test');
    vi.stubEnv('EMAIL_FROM', 'Test <no-reply@example.test>');
    try {
      await withRollback(async (tx, companyId) => {
        const row = await queued(tx, companyId);
        vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ message: 'down' }), { status: 500 })));
        const now = new Date();
        const result = await drainMessages(asDb(tx), 100, now);
        expect(result).toMatchObject({ claimed: 1, retried: 1 });
        const after = await get(tx, row.id);
        expect(after.state).toBe('queued');
        expect(after.attempts).toBe(1);
        expect(after.lockedUntil).toBeNull();
        expect(after.availableAt.getTime()).toBe(now.getTime() + MIN);
      });
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  it('a stale worker cannot overwrite a row that was claimed again', async () => {
    vi.stubEnv('RESEND_API_KEY', 're_test');
    vi.stubEnv('EMAIL_FROM', 'Test <no-reply@example.test>');
    try {
      await withRollback(async (tx, companyId) => {
        const row = await queued(tx, companyId);
        const t0 = new Date();
        // While the send is in flight the lease "expires" and a second worker claims the row.
        vi.stubGlobal('fetch', vi.fn(async () => {
          await claimMessages(asDb(tx), 100, new Date(t0.getTime() + 60 * MIN));
          return new Response(JSON.stringify({ id: 'em_stale' }), { status: 200 });
        }));
        const result = await drainMessages(asDb(tx), 100, t0);
        expect(result.sent).toBe(0);
        const after = await get(tx, row.id);
        expect(after.state).toBe('queued');
        expect(after.attempts).toBe(2);
        expect(after.providerId).toBeNull();
      });
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });
});
