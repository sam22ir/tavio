import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadDevEnv } from '@/core/env/load-dev-env';
import { deleteTestCompanies } from '@/testing/db-cleanup';
import { getDb } from '@/core/db/client';
import { companies, memberships, roles, users } from '@/core/db/schema';
import { withTenant } from '@/core/db/tenant';
import { leads } from '@/modules/crm/schema';
import { POST } from '@/app/api/v1/[...path]/route';
import { createApiKey } from '../service/api-keys';

loadDevEnv();

const db = getDb();
const userId = randomUUID();
const companyId = randomUUID();
const payload = {
  source: 'revora-facilite', channel: 'web', name: 'Route Test', phone: '0550123456', wilaya: 'Oran', locale: 'ar',
  employment: 'Retraité', salaryPaidVia: 'Compte CCP', netSalaryDzd: 65000, months: 24,
  cashTotalDzd: 112000, financedTotalDzd: 129920, monthlyDzd: 5413,
  items: [{ id: 107, name: 'Lave-linge', priceDzd: 112000 }],
};

const call = (token: string) =>
  POST(
    new Request('https://crm.test/api/v1/leads', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(payload) }),
    { params: Promise.resolve({ path: ['leads'] }) },
  );

describe.skipIf(!process.env.TAVIO_W5_DB)('POST /api/v1/leads (route, integration)', () => {
  let writeToken = '';
  let readToken = '';
  beforeAll(async () => {
    await db.insert(users).values({ id: userId, email: `leads-route-${userId}@test.invalid`, name: 'Leads route test' });
    await db.insert(companies).values({ id: companyId, legalName: 'Leads Route', displayName: 'Leads Route' });
    const [ownerRole] = await db.insert(roles).values({ companyId, key: 'owner', name: 'Owner', isSystem: true }).returning({ id: roles.id });
    await db.insert(memberships).values({ companyId, userId, roleId: ownerRole!.id, status: 'active' });
    const admin = { userId, companyId,
  dealerId: null, perms: new Set(['platform.api_key.write', 'platform.api_key.read']), locale: 'fr' as const };
    const w = await withTenant(admin, (ctx) => createApiKey(ctx, { name: 'facilite', scopes: ['leads:write'] }));
    const r = await withTenant(admin, (ctx) => createApiKey(ctx, { name: 'reader', scopes: ['products:read'] }));
    if (!w.ok || !r.ok) throw new Error('key setup failed');
    writeToken = w.value.token;
    readToken = r.value.token;
  }, 120_000);
  afterAll(async () => {
    await deleteTestCompanies(db, [companyId]);
    await db.delete(users).where(inArray(users.id, [userId]));
  }, 120_000);

  it('201 with the lead reference for a leads:write key', async () => {
    const res = await call(writeToken);
    expect(res.status).toBe(201);
    const json = (await res.json()) as { data: { id: string; reference: string } };
    expect(json.data.reference).toMatch(/^LEAD-/);
    const [lead] = await db.select().from(leads).where(eq(leads.id, json.data.id));
    expect(lead).toMatchObject({ wilayaCode: '31', channel: 'web' });
  });
  it('403 for a key without the scope, 401 without a key', async () => {
    expect((await call(readToken)).status).toBe(403);
    expect((await call('nope')).status).toBe(401);
  });
});
