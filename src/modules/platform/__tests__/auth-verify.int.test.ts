import { randomUUID } from 'node:crypto';
import { eq, inArray, notInArray } from 'drizzle-orm';
import { hashPassword } from 'better-auth/crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadDevEnv } from '@/core/env/load-dev-env';
import { deleteTestCompanies } from '@/testing/db-cleanup';
import { getDb } from '@/core/db/client';
import { accounts, companies, dealers, memberships, roles, sessions, users } from '@/core/db/schema';
import { withTenant } from '@/core/db/tenant';
import { POST } from '@/app/api/v1/[...path]/route';
import { authRateLimits } from '../schema';
import { createApiKey } from '../service/api-keys';

loadDevEnv();

const db = getDb();
const PASSWORD = 'correct-horse-battery';
const tag = randomUUID().slice(0, 8);
const companyA = randomUUID();
const companyB = randomUUID();
const ownerA = { id: randomUUID(), email: `owner-a-${tag}@test.invalid` };
const ownerB = { id: randomUUID(), email: `owner-b-${tag}@test.invalid` };
const staffA = { id: randomUUID(), email: `staff-a-${tag}@test.invalid` };
const limited = { id: randomUUID(), email: `limited-${tag}@test.invalid` };
const allUserIds = [ownerA.id, ownerB.id, staffA.id, limited.id];

let key = '';
let keyWithoutScope = '';
let preexistingRateKeys: string[] = [];

type Json = { userId?: string; name?: string; role?: string; dealerId?: unknown; error?: { code: string } };

async function verify(token: string | null, body: unknown): Promise<{ status: number; json: Json }> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (token !== null) headers.authorization = `Bearer ${token}`;
  const res = await POST(new Request('https://crm.test/api/v1/auth/verify', { method: 'POST', headers, body: JSON.stringify(body) }), {
    params: Promise.resolve({ path: ['auth', 'verify'] }),
  });
  return { status: res.status, json: (await res.json()) as Json };
}

async function addUser(u: { id: string; email: string }, companyId: string, roleId: string, password: string | null = PASSWORD) {
  await db.insert(users).values({ id: u.id, email: u.email, name: `Test ${u.id.slice(0, 4)}` });
  if (password !== null) {
    await db.insert(accounts).values({ userId: u.id, accountId: u.id, providerId: 'credential', password: await hashPassword(password) });
  }
  await db.insert(memberships).values({ companyId, userId: u.id, roleId, status: 'active' });
}

describe.skipIf(!process.env.TAVIO_W5_DB)('POST /auth/verify (integration)', () => {
  beforeAll(async () => {
    preexistingRateKeys = (await db.select({ key: authRateLimits.key }).from(authRateLimits)).map((r) => r.key);
    await db.insert(companies).values([
      { id: companyA, legalName: 'Verify A', displayName: 'Verify A' },
      { id: companyB, legalName: 'Verify B', displayName: 'Verify B' },
    ]);
    const [ownerRoleA] = await db.insert(roles).values({ companyId: companyA, key: 'owner', name: 'Owner', isSystem: true }).returning({ id: roles.id });
    const [staffRoleA] = await db.insert(roles).values({ companyId: companyA, key: 'staff', name: 'Staff', isSystem: false }).returning({ id: roles.id });
    const [ownerRoleB] = await db.insert(roles).values({ companyId: companyB, key: 'owner', name: 'Owner', isSystem: true }).returning({ id: roles.id });
    await addUser(ownerA, companyA, ownerRoleA!.id);
    await addUser(staffA, companyA, staffRoleA!.id);
    await addUser(ownerB, companyB, ownerRoleB!.id);
    await addUser(limited, companyA, ownerRoleA!.id);

    const admin = { userId: ownerA.id, companyId: companyA, dealerId: null, perms: new Set(['platform.api_key.write', 'platform.api_key.read']), locale: 'fr' as const };
    const [withScope, withoutScope] = await Promise.all([
      withTenant(admin, (ctx) => createApiKey(ctx, { name: 'verify', scopes: ['auth:verify'] })),
      withTenant(admin, (ctx) => createApiKey(ctx, { name: 'no-scope', scopes: ['products:read'] })),
    ]);
    if (!withScope.ok || !withoutScope.ok) throw new Error('key setup failed');
    key = withScope.value.token;
    keyWithoutScope = withoutScope.value.token;
  }, 120_000);

  afterAll(async () => {
    await deleteTestCompanies(db, [companyA, companyB]);
    await db.delete(users).where(inArray(users.id, allUserIds));
    // Remove only the counters this file created.
    if (preexistingRateKeys.length) await db.delete(authRateLimits).where(notInArray(authRateLimits.key, preexistingRateKeys));
    else await db.delete(authRateLimits);
  }, 120_000);

  it('owner of the key company with the right password gets 200 and no session row is created', async () => {
    const before = await db.select({ id: sessions.id }).from(sessions);
    const res = await verify(key, { email: ownerA.email, password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ userId: ownerA.id, role: 'owner', dealerId: null });
    expect(res.json).not.toHaveProperty('data');
    const after = await db.select({ id: sessions.id }).from(sessions);
    expect(after.length).toBe(before.length);
  });

  it('email match ignores case', async () => {
    const res = await verify(key, { email: ownerA.email.toUpperCase(), password: PASSWORD });
    expect(res.status).toBe(200);
  });

  it('wrong password gets the generic 401', async () => {
    const res = await verify(key, { email: ownerA.email, password: 'wrong' });
    expect(res.status).toBe(401);
    expect(res.json.error?.code).toBe('INVALID_CREDENTIALS');
  });

  it('an owner of another company gets the same 401', async () => {
    const res = await verify(key, { email: ownerB.email, password: PASSWORD });
    expect(res.status).toBe(401);
    expect(res.json.error?.code).toBe('INVALID_CREDENTIALS');
  });

  it('a non-owner member of the company gets the same 401', async () => {
    const res = await verify(key, { email: staffA.email, password: PASSWORD });
    expect(res.status).toBe(401);
    expect(res.json.error?.code).toBe('INVALID_CREDENTIALS');
  });

  it('unknown email and malformed body get the same 401', async () => {
    expect((await verify(key, { email: `nobody-${tag}@test.invalid`, password: PASSWORD })).json.error?.code).toBe('INVALID_CREDENTIALS');
    const bad = await verify(key, { email: 'not-an-email' });
    expect(bad.status).toBe(401);
    expect(bad.json.error?.code).toBe('INVALID_CREDENTIALS');
  });

  it('a key without the auth:verify scope gets the generic 401 INVALID_CREDENTIALS, a missing key 401 UNAUTHENTICATED', async () => {
    const scoped = await verify(keyWithoutScope, { email: ownerA.email, password: PASSWORD });
    expect(scoped.status).toBe(401);
    expect(scoped.json.error?.code).toBe('INVALID_CREDENTIALS');
    const none = await verify('tvk_not_a_real_key', { email: ownerA.email, password: PASSWORD });
    expect(none.status).toBe(401);
    expect(none.json.error?.code).toBe('UNAUTHENTICATED');
  });

  it('the 11th attempt for one email in the window gets 429, even with the right password', async () => {
    for (let i = 0; i < 10; i++) {
      const res = await verify(key, { email: limited.email, password: 'wrong' });
      expect(res.status).toBe(401);
    }
    const eleventh = await verify(key, { email: limited.email, password: PASSWORD });
    expect(eleventh.status).toBe(429);
    expect(eleventh.json.error?.code).toBe('RATE_LIMITED');
  });

  it('the rate-limit table holds hashed keys, not emails', async () => {
    const rows = await db.select({ key: authRateLimits.key }).from(authRateLimits).where(eq(authRateLimits.key, authRateLimits.key));
    expect(rows.some((r) => r.key.includes('@'))).toBe(false);
  });
});

describe.skipIf(!process.env.TAVIO_W5_DB)('POST /auth/verify with audience cash (integration)', () => {
  const companyC = randomUUID();
  const dealerC = randomUUID();
  const courierC = { id: randomUUID(), email: `courier-c-${tag}@test.invalid` };
  const dealerUserC = { id: randomUUID(), email: `dealer-c-${tag}@test.invalid` };
  let cashKey = '';
  let legacyKey = '';

  beforeAll(async () => {
    await db.insert(companies).values({ id: companyC, legalName: 'Verify C', displayName: 'Verify C' });
    const [courierRole] = await db.insert(roles).values({ companyId: companyC, key: 'courier', name: 'Courier', isSystem: true }).returning({ id: roles.id });
    const [dealerRole] = await db.insert(roles).values({ companyId: companyC, key: 'dealer', name: 'Dealer', isSystem: true }).returning({ id: roles.id });
    await db.insert(dealers).values({ id: dealerC, companyId: companyC, name: 'Verify dealer', code: `VD${tag}` });
    await addUser(courierC, companyC, courierRole!.id);
    await db.insert(users).values({ id: dealerUserC.id, email: dealerUserC.email, name: 'Dealer user' });
    await db.insert(accounts).values({ userId: dealerUserC.id, accountId: dealerUserC.id, providerId: 'credential', password: await hashPassword(PASSWORD) });
    await db.insert(memberships).values({ companyId: companyC, userId: dealerUserC.id, roleId: dealerRole!.id, status: 'active', dealerId: dealerC });

    const admin = { userId: courierC.id, companyId: companyC, dealerId: null, perms: new Set(['platform.api_key.write', 'platform.api_key.read']), locale: 'fr' as const };
    const [cash, legacy] = await Promise.all([
      withTenant(admin, (ctx) => createApiKey(ctx, { name: 'cash', scopes: ['cash:auth'] })),
      withTenant(admin, (ctx) => createApiKey(ctx, { name: 'legacy', scopes: ['auth:verify'] })),
    ]);
    if (!cash.ok || !legacy.ok) throw new Error('key setup failed');
    cashKey = cash.value.token;
    legacyKey = legacy.value.token;
  }, 120_000);

  afterAll(async () => {
    await deleteTestCompanies(db, [companyC]);
    await db.delete(users).where(inArray(users.id, [courierC.id, dealerUserC.id]));
  }, 120_000);

  it('a cash key with audience cash signs a courier in with role courier', async () => {
    const res = await verify(cashKey, { email: courierC.email, password: PASSWORD, audience: 'cash' });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ userId: courierC.id, role: 'courier', dealerId: null });
  });

  it('a cash key with audience cash signs a dealer in with its dealerId', async () => {
    const res = await verify(cashKey, { email: dealerUserC.email, password: PASSWORD, audience: 'cash' });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ userId: dealerUserC.id, role: 'dealer', dealerId: dealerC });
  });

  it('a courier is refused without the cash audience, even with the legacy key', async () => {
    const res = await verify(legacyKey, { email: courierC.email, password: PASSWORD });
    expect(res.status).toBe(401);
    expect(res.json.error?.code).toBe('INVALID_CREDENTIALS');
  });

  it('a key with only auth:verify is refused with audience cash', async () => {
    const res = await verify(legacyKey, { email: courierC.email, password: PASSWORD, audience: 'cash' });
    expect(res.status).toBe(401);
    expect(res.json.error?.code).toBe('INVALID_CREDENTIALS');
  });

  it('a key with only cash:auth is refused without an audience', async () => {
    const res = await verify(cashKey, { email: courierC.email, password: PASSWORD });
    expect(res.status).toBe(401);
    expect(res.json.error?.code).toBe('INVALID_CREDENTIALS');
  });
});
