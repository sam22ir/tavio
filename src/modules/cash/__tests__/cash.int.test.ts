// Revora Cash against the database. Gated like dealer-rls.int.test.ts: runs only when TAVIO_W5_DB is set and migration 0027 is applied.
// Covers: state guards, the fixture flow, custody after a settlement, idempotency, RLS scope, and concurrent payouts.
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deleteTestCompanies } from '@/testing/db-cleanup';
import { getDb } from '@/core/db/client';
import { withTenant, type TenantArgs } from '@/core/db/tenant';
import { DEALER_SCOPE_ALL } from '@/core/tenancy/dealer-scope';
import type { Db } from '@/core/db/types';
import { dispatchCash, type CashReply } from '../service/http';
import type { Result } from '@/core/result';

const CASH_PERMS = new Set([
  'cash.collection.read',
  'cash.collection.write',
  'cash.collection.collect',
  'cash.remittance.confirm',
  'cash.transfer.confirm',
  'cash.payout.write',
  'cash.deposit.write',
  'cash.statement.read',
]);

async function asOwner<T>(companyId: string, fn: (db: Db) => Promise<T>): Promise<T> {
  return getDb().transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.company_id', ${companyId}, true), set_config('app.dealer_id', ${DEALER_SCOPE_ALL}, true)`);
    return fn(tx as unknown as Db);
  });
}

async function call(
  args: TenantArgs,
  method: string,
  path: string,
  opts: { id?: string; raw?: unknown; query?: Record<string, string> } = {},
): Promise<Result<CashReply>> {
  return withTenant(args, (ctx) =>
    dispatchCash(ctx, {
      method,
      path,
      id: opts.id ?? null,
      raw: opts.raw ?? null,
      query: new URLSearchParams(opts.query ?? {}),
    }),
  );
}

describe.skipIf(!process.env.TAVIO_W5_DB)('revora cash (database)', () => {
  const companyId = randomUUID();
  const owner = randomUUID();
  const courier = randomUUID();
  const courier2 = randomUUID();
  const dealerUser = randomUUID();
  const dealerA = randomUUID();
  const dealerB = randomUUID();
  const roleOwner = randomUUID();
  const roleCourier = randomUUID();
  const roleDealer = randomUUID();

  const staff: TenantArgs = { userId: owner, companyId, dealerId: null, perms: CASH_PERMS, locale: 'en' };
  const dealerScope = (dealerId: string): TenantArgs => ({ userId: dealerUser, companyId, dealerId, perms: CASH_PERMS, locale: 'en' });

  beforeAll(async () => {
    const db = getDb();
    await db.execute(sql`insert into companies (id, legal_name, display_name) values (${companyId}, 'Cash Test', 'Cash Test')`);
    for (const [id, tag] of [[owner, 'owner'], [courier, 'courier'], [courier2, 'courier2'], [dealerUser, 'dealer']] as const) {
      await db.execute(sql`insert into users (id, email, name) values (${id}, ${`cash-${tag}-${id}@test.invalid`}, ${`Cash ${tag}`})`);
    }
    await asOwner(companyId, async (tx) => {
      await tx.execute(sql`insert into roles (id, company_id, key, name, is_system) values
        (${roleOwner}, ${companyId}, 'owner', 'Owner', true),
        (${roleCourier}, ${companyId}, 'courier', 'Courier', true),
        (${roleDealer}, ${companyId}, 'dealer', 'Dealer', true)`);
      await tx.execute(sql`insert into dealers (id, company_id, name, code, commission_bps) values
        (${dealerA}, ${companyId}, 'Dealer A', 'CA', 1000), (${dealerB}, ${companyId}, 'Dealer B', 'CB', 2000)`);
      await tx.execute(sql`insert into memberships (company_id, user_id, role_id, status) values
        (${companyId}, ${owner}, ${roleOwner}, 'active'),
        (${companyId}, ${courier}, ${roleCourier}, 'active'),
        (${companyId}, ${courier2}, ${roleCourier}, 'active')`);
      await tx.execute(sql`insert into memberships (company_id, user_id, role_id, status, dealer_id) values
        (${companyId}, ${dealerUser}, ${roleDealer}, 'active', ${dealerA})`);
    });
  });

  afterAll(async () => {
    await deleteTestCompanies(getDb(), [companyId]);
  });

  async function createCod(dealerId: string | null, expected: string, key: string): Promise<string> {
    const r = await call(staff, 'POST', 'cash/collections', {
      raw: { method: 'cod', expectedCents: expected, customerName: 'Test client', orderRef: `ORD-${key}`, dealerId, idempotencyKey: key },
    });
    if (!r.ok) throw new Error(r.error.message);
    return (r.value.body as { data: { id: string } }).data.id;
  }

  async function driveToRemitted(id: string, amount: string): Promise<void> {
    const assign = await call(staff, 'POST', 'cash/collections/:id/assign', { id, raw: { courierId: courier } });
    expect(assign.ok).toBe(true);
    const collect = await call(staff, 'POST', 'cash/collections/:id/collect', { id, raw: { courierId: courier, collectedCents: amount } });
    expect(collect.ok).toBe(true);
  }

  it('refuses a collect from the wrong state with STATE, and a wrong courier with FORBIDDEN', async () => {
    const id = await createCod(null, '100000', `guard-${randomUUID().slice(0, 8)}`);
    const early = await call(staff, 'POST', 'cash/collections/:id/collect', { id, raw: { courierId: courier, collectedCents: '100000' } });
    expect(!early.ok && early.error.code).toBe('STATE');
    await call(staff, 'POST', 'cash/collections/:id/assign', { id, raw: { courierId: courier } });
    const wrong = await call(staff, 'POST', 'cash/collections/:id/collect', { id, raw: { courierId: courier2, collectedCents: '100000' } });
    expect(!wrong.ok && wrong.error.code).toBe('FORBIDDEN');
  });

  it('a remittance confirmed by the courier is FORBIDDEN', async () => {
    const id = await createCod(null, '50000', `self-${randomUUID().slice(0, 8)}`);
    await driveToRemitted(id, '50000');
    const r = await call(staff, 'POST', 'cash/remittances', {
      raw: { courierId: courier, collectionIds: [id], countedCents: '50000', confirmedBy: courier },
    });
    expect(!r.ok && r.error.code).toBe('FORBIDDEN');
    // Clear the money with a valid confirmer so the courier's custody is zero for the tests that follow.
    const ok = await call(staff, 'POST', 'cash/remittances', {
      raw: { courierId: courier, collectionIds: [id], countedCents: '50000', confirmedBy: owner },
    });
    expect(ok.ok).toBe(true);
  });

  it('create is idempotent: the same key returns the same collection and creates no second row', async () => {
    const key = `idem-${randomUUID().slice(0, 8)}`;
    const first = await createCod(dealerA, '200000', key);
    const second = await createCod(dealerA, '200000', key);
    expect(second).toBe(first);
    const rows = await asOwner(companyId, (db) => db.execute(sql`select count(*)::int as n from cash_collections where idempotency_key = ${key}`));
    expect((rows.rows as Array<{ n: number }>)[0]?.n).toBe(1);
  });

  it('short remittance then empty-list settlement returns custody to zero', async () => {
    const id = await createCod(null, '800000', `short-${randomUUID().slice(0, 8)}`);
    await driveToRemitted(id, '800000');
    const remit = await call(staff, 'POST', 'cash/remittances', {
      raw: { courierId: courier, collectionIds: [id], countedCents: '700000', confirmedBy: owner, discrepancyNote: 'short 100000' },
    });
    expect(remit.ok).toBe(true);
    const settle = await call(staff, 'POST', 'cash/remittances', {
      raw: { courierId: courier, collectionIds: [], countedCents: '100000', confirmedBy: owner, discrepancyNote: 'settles the shortage' },
    });
    expect(settle.ok).toBe(true);
    const balances = await call(staff, 'GET', 'cash/balances');
    const body = (balances.ok && balances.value.body) as { data: { couriers: Array<{ courierId: string; custodyCents: string }> } };
    const mine = body.data.couriers.find((c) => c.courierId === courier);
    expect(mine?.custodyCents).toBe('0');
  });

  it('two concurrent payouts that together exceed the eligible balance cannot both succeed', async () => {
    const dealer = randomUUID();
    await asOwner(companyId, (db) =>
      db.execute(sql`insert into dealers (id, company_id, name, code, commission_bps) values (${dealer}, ${companyId}, 'Dealer C', ${`C${dealer.slice(0, 6)}`}, 0)`),
    );
    const id = await createCod(dealer, '100000', `conc-${randomUUID().slice(0, 8)}`);
    await driveToRemitted(id, '100000');
    await call(staff, 'POST', 'cash/remittances', { raw: { courierId: courier, collectionIds: [id], countedCents: '100000', confirmedBy: owner } });
    const pay = () =>
      call(staff, 'POST', 'cash/payouts', { raw: { dealerId: dealer, amountCents: '70000', method: 'bank', paidBy: owner } });
    const [x, y] = await Promise.all([pay(), pay()]);
    const successes = [x, y].filter((r) => r.ok).length;
    expect(successes).toBe(1);
  });

  it('a dealer-scoped session sees only its own collections; an unset dealer scope sees none', async () => {
    const mine = await createCod(dealerA, '10000', `rls-a-${randomUUID().slice(0, 8)}`);
    const theirs = await createCod(dealerB, '10000', `rls-b-${randomUUID().slice(0, 8)}`);
    const list = await call(dealerScope(dealerA), 'GET', 'cash/collections', { query: { limit: '200' } });
    const ids = list.ok ? ((list.value.body as { data: Array<{ id: string }> }).data.map((r) => r.id)) : [];
    expect(ids).toContain(mine);
    expect(ids).not.toContain(theirs);
    const unset = await getDb().transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.company_id', ${companyId}, true)`);
      await tx.execute(sql`set local role tavio_app`);
      const rows = await tx.execute(sql`select count(*)::int as n from cash_collections`);
      return (rows.rows as Array<{ n: number }>)[0]?.n;
    });
    expect(unset).toBe(0);
  });
});

// --- Replay of the shared fixtures (docs/cash-fixtures.json) against the database -------------------------------
// The fake CRM on the Cash side is built from the same file. This replay is the guard that keeps the real service
// and the fixtures in step: every request is sent in array order, ids are mapped, and status and body are compared.
interface Fixture {
  name: string;
  after: string[];
  request: { method: string; path: string; body?: unknown };
  response: { status: number; body: unknown };
}

const FIXTURES: Fixture[] = JSON.parse(
  readFileSync(fileURLToPath(new URL('../../../../../docs/cash-fixtures.json', import.meta.url)), 'utf8'),
) as Fixture[];

const HTTP_STATUS: Record<string, number> = {
  VALIDATION: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  MODULE_DISABLED: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  STATE: 409,
  EXCEEDS_BALANCE: 409,
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Replaces ids (through the map), ISO timestamps, calendar dates and the reference year with fixed placeholders. */
function normalize(value: unknown, ids: Map<string, string>): unknown {
  if (typeof value === 'string') {
    if (ids.has(value)) return ids.get(value);
    if (/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(value)) return '<ts>';
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return '<date>';
    return value.replace(/^CSH-\d{4}-/, 'CSH-<y>-');
  }
  if (Array.isArray(value)) return value.map((v) => normalize(v, ids));
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, normalize(v, ids)]));
  }
  return value;
}

describe.skipIf(!process.env.TAVIO_W5_DB)('shared fixtures replayed against the database', () => {
  const company = randomUUID();
  // fixture id -> real id, and the reverse for normalising responses back to fixture ids.
  const real = new Map<string, string>();
  const reverse = new Map<string, string>();
  const seed = (fixtureId: string): string => {
    const id = randomUUID();
    real.set(fixtureId, id);
    reverse.set(id, fixtureId);
    return id;
  };
  const dealerFx = '00000000-0000-4000-8000-000000000001';
  const karimFx = '00000000-0000-4000-8000-000000000002';
  const ownerFx = '00000000-0000-4000-8000-000000000003';
  const yacineFx = '00000000-0000-4000-8000-000000000004';
  const args: TenantArgs = { userId: '', companyId: company, dealerId: null, perms: CASH_PERMS, locale: 'en' };

  beforeAll(async () => {
    const db = getDb();
    const dealerId = seed(dealerFx);
    const karim = seed(karimFx);
    const owner = seed(ownerFx);
    const yacine = seed(yacineFx);
    args.userId = owner;
    await db.execute(sql`insert into companies (id, legal_name, display_name) values (${company}, 'Fixture Replay', 'Fixture Replay')`);
    for (const [id, name] of [[owner, 'Owner'], [karim, 'Karim'], [yacine, 'Yacine']] as const) {
      await db.execute(sql`insert into users (id, email, name) values (${id}, ${`replay-${id}@test.invalid`}, ${name})`);
    }
    await asOwner(company, async (tx) => {
      const roleOwner = randomUUID();
      const roleCourier = randomUUID();
      await tx.execute(sql`insert into roles (id, company_id, key, name, is_system) values
        (${roleOwner}, ${company}, 'owner', 'Owner', true), (${roleCourier}, ${company}, 'courier', 'Courier', true)`);
      await tx.execute(sql`insert into dealers (id, company_id, name, code, commission_bps) values
        (${dealerId}, ${company}, 'Dealer Alpha', 'ALPHA', 1000)`);
      await tx.execute(sql`insert into memberships (company_id, user_id, role_id, status) values
        (${company}, ${owner}, ${roleOwner}, 'active'),
        (${company}, ${karim}, ${roleCourier}, 'active'),
        (${company}, ${yacine}, ${roleCourier}, 'active')`);
    });
  });

  afterAll(async () => {
    await deleteTestCompanies(getDb(), [company]);
  });

  it('replays every fixture in order: same statuses, same bodies after id and time normalisation', async () => {
    const toReal = (v: unknown): unknown => {
      if (typeof v === 'string') return real.get(v) ?? v;
      if (Array.isArray(v)) return v.map(toReal);
      if (v !== null && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toReal(x)]));
      return v;
    };
    for (const f of FIXTURES) {
      let id: string | null = null;
      const path = f.request.path
        .split('/')
        .filter((seg) => seg.length > 0)
        .map((seg) => {
          if (UUID.test(seg) && real.has(seg)) {
            id = real.get(seg) ?? null;
            return ':id';
          }
          return seg;
        })
        .join('/');
      const result = await call(args, f.request.method, path, { id: id ?? undefined, raw: toReal(f.request.body) });
      const status = result.ok ? result.value.status : (HTTP_STATUS[result.error.code] ?? 500);
      const body = result.ok ? result.value.body : { error: { code: result.error.code, message: result.error.message } };

      // Learn the real id of an entity the fixture creates, so later fixtures can reference it.
      const expectedId = (f.response.body as { data?: { id?: string } }).data?.id;
      const gotId = (body as { data?: { id?: string } }).data?.id;
      if (expectedId && gotId && !real.has(expectedId)) {
        real.set(expectedId, gotId);
        reverse.set(gotId, expectedId);
      }

      expect(status, f.name).toBe(f.response.status);
      expect(normalize(body, reverse), f.name).toEqual(normalize(f.response.body, new Map()));
    }
  });
});
