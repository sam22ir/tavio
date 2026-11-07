// Revora Cash against the database. Gated like dealer-rls.int.test.ts: runs only when TAVIO_W5_DB is set and migration 0027 is applied.
// Covers: state guards, the fixture flow, custody after a settlement, idempotency, RLS scope, and concurrent payouts.
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { inArray, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deleteTestCompanies } from '@/testing/db-cleanup';
import { getDb } from '@/core/db/client';
import { withTenant, type TenantArgs } from '@/core/db/tenant';
import { DEALER_SCOPE_ALL } from '@/core/tenancy/dealer-scope';
import type { Db } from '@/core/db/types';
import { dispatchCash, type CashReply } from '../service/http';
import type { Result } from '@/core/result';
import { users } from '@/core/db/schema';
import { GET, POST } from '@/app/api/v1/[...path]/route';
import { createApiKey } from '@/modules/platform/service/api-keys';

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
    await getDb().delete(users).where(inArray(users.id, [owner, courier, courier2, dealerUser]));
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

// --- Replay of the shared fixtures (docs/cash-fixtures.json) through the REST route -----------------------------
// The fake CRM on the Cash side is built from the same file. This replay sends each request through the real route
// (key, scope, module gate, id validation, status mapping), in array order, and compares status and body.
interface Fixture {
  name: string;
  after: string[];
  request: { method: string; path: string; body?: unknown };
  response: { status: number; body: unknown };
}

const FIXTURE_PATH = fileURLToPath(new URL('../../../../../docs/cash-fixtures.json', import.meta.url));
const hasFixtures = existsSync(FIXTURE_PATH);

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

describe.skipIf(!process.env.TAVIO_W5_DB || !hasFixtures)('shared fixtures replayed through the REST route', () => {
  const FIXTURES = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as Fixture[];
  const company = randomUUID();
  const owner = randomUUID();
  // fixture id -> real id, and the reverse for normalising responses back to fixture ids.
  const real = new Map<string, string>();
  const reverse = new Map<string, string>();
  const bind = (fixtureId: string, realId: string) => {
    real.set(fixtureId, realId);
    reverse.set(realId, fixtureId);
  };
  const adminArgs: TenantArgs = {
    userId: owner,
    companyId: company,
    dealerId: null,
    perms: new Set(['platform.api_key.write', 'platform.api_key.read']),
    locale: 'fr',
  };
  let cashKey = '';
  let readKey = '';

  const toReal = (v: unknown): unknown => {
    if (typeof v === 'string') return real.get(v) ?? v;
    if (Array.isArray(v)) return v.map(toReal);
    if (v !== null && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toReal(x)]));
    return v;
  };

  /** Sends one request through the catch-all route with a bearer key. Path segments that are fixture ids become real ids. */
  async function send(method: string, fixturePath: string, body: unknown, token = cashKey): Promise<{ status: number; json: unknown }> {
    const segments = fixturePath.split('/').filter((seg) => seg.length > 0).map((seg) => real.get(seg) ?? seg);
    const init: RequestInit = { method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' } };
    if (body !== undefined) init.body = JSON.stringify(toReal(body));
    const request = new Request(`https://crm.test/api/v1/${segments.join('/')}`, init);
    const context = { params: Promise.resolve({ path: segments }) };
    const res = method === 'GET' ? await GET(request, context) : await POST(request, context);
    return { status: res.status, json: await res.json() };
  }

  beforeAll(async () => {
    const db = getDb();
    const dealerId = randomUUID();
    const karim = randomUUID();
    const yacine = randomUUID();
    bind('00000000-0000-4000-8000-000000000001', dealerId);
    bind('00000000-0000-4000-8000-000000000002', karim);
    bind('00000000-0000-4000-8000-000000000003', owner);
    bind('00000000-0000-4000-8000-000000000004', yacine);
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
      await tx.execute(sql`insert into company_modules (company_id, module_id, version, enabled, enabled_at)
        values (${company}, 'cash', '0.1.0', true, now())`);
    });
    const [write, read] = await Promise.all([
      withTenant(adminArgs, (ctx) => createApiKey(ctx, { name: 'replay', scopes: ['cash:read', 'cash:write'] })),
      withTenant(adminArgs, (ctx) => createApiKey(ctx, { name: 'read-only', scopes: ['cash:read'] })),
    ]);
    if (!write.ok || !read.ok) throw new Error('key setup failed');
    cashKey = write.value.token;
    readKey = read.value.token;
  });

  afterAll(async () => {
    await deleteTestCompanies(getDb(), [company]);
    await getDb().delete(users).where(inArray(users.id, [owner]));
  });

  it('replays every fixture in order: same statuses, same bodies after id and time normalisation', async () => {
    for (const f of FIXTURES) {
      const res = await send(f.request.method, f.request.path, f.request.body);
      // Learn the real id of an entity the fixture creates, so later fixtures can reference it.
      const expectedId = (f.response.body as { data?: { id?: string } }).data?.id;
      const gotId = (res.json as { data?: { id?: string } }).data?.id;
      if (expectedId && gotId && !real.has(expectedId)) bind(expectedId, gotId);

      expect(res.status, f.name).toBe(f.response.status);
      expect(normalize(res.json, reverse), f.name).toEqual(normalize(f.response.body, new Map()));
    }
  }, 180_000);

  it('a key with only cash:read is refused for a write with 403, not a silent success', async () => {
    const res = await send('POST', 'cash/collections', { method: 'cod', expectedCents: '1000', customerName: 'x', orderRef: 'x' }, readKey);
    expect(res.status).toBe(403);
    expect((res.json as { error: { code: string } }).error.code).toBe('FORBIDDEN');
  });

  it('with the cash module disabled every cash route is 403 MODULE_DISABLED, and enabling it again restores access', async () => {
    const db = getDb();
    await db.execute(sql`update company_modules set enabled = false where company_id = ${company} and module_id = 'cash'`);
    const off = await send('GET', 'cash/dealers', undefined);
    expect(off.status).toBe(403);
    expect((off.json as { error: { code: string } }).error.code).toBe('MODULE_DISABLED');
    await db.execute(sql`update company_modules set enabled = true where company_id = ${company} and module_id = 'cash'`);
    const on = await send('GET', 'cash/dealers', undefined);
    expect(on.status).toBe(200);
  });
});
