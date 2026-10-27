import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadDevEnv } from '@/core/env/load-dev-env';
import { deleteTestCompanies } from '@/testing/db-cleanup';
import { getDb } from '@/core/db/client';
import { companies, users } from '@/core/db/schema';
import { withTenant } from '@/core/db/tenant';
import { messages } from '@/modules/chatter/schema';
import { leads } from '@/modules/crm/schema';
import { createLeadRest, leadBody, permsForScopes } from '../service/rest';

loadDevEnv();

const db = getDb();
const userId = randomUUID();
const companyId = randomUUID();

const body = leadBody.parse({
  source: 'revora-facilite', channel: 'web', name: 'Test User', phone: '0550123456', wilaya: 'Alger', locale: 'fr',
  employment: 'Employé secteur public', salaryPaidVia: 'Compte CCP', netSalaryDzd: 65000, months: 36,
  cashTotalDzd: 208000, financedTotalDzd: 257920, monthlyDzd: 7164,
  items: [{ id: 107, name: 'Lave-linge', priceDzd: 112000 }, { id: 102, name: 'Lave-vaisselle', priceDzd: 96000 }],
});

describe.skipIf(!process.env.TAVIO_W5_DB)('POST /api/v1/leads service (integration)', () => {
  beforeAll(async () => {
    await db.insert(users).values({ id: userId, email: `leads-rest-${userId}@test.invalid`, name: 'Leads REST test' });
    await db.insert(companies).values({ id: companyId, legalName: 'Leads REST', displayName: 'Leads REST' });
  });
  afterAll(async () => {
    await deleteTestCompanies(db, [companyId]);
    await db.delete(users).where(inArray(users.id, [userId]));
  }, 120_000);

  it('creates a lead with its financing note using only the leads:write permission', async () => {
    const perms = permsForScopes(['leads:write']);
    const created = await withTenant({ userId, companyId,
  dealerId: null, perms, locale: 'fr' }, (ctx) => createLeadRest(ctx, body));
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const [lead] = await db.select().from(leads).where(eq(leads.id, created.value.id));
    expect(lead).toMatchObject({ channel: 'web', source: 'website', wilayaCode: '16', phone: '0550123456', contactName: 'Test User' });
    const notes = await db.select().from(messages).where(eq(messages.recordId, created.value.id));
    expect(notes).toHaveLength(1);
    expect(notes[0]?.body).toContain('Lave-vaisselle');
  });

  it('is refused without the permission', async () => {
    const result = await withTenant({ userId, companyId,
  dealerId: null, perms: new Set(), locale: 'fr' }, (ctx) => createLeadRest(ctx, body));
    expect(result.ok).toBe(false);
  });
});
