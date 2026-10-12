import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadDevEnv } from '@/core/env/load-dev-env';
import { getDb } from '@/core/db/client';
import { companies, users } from '@/core/db/schema';
import { withTenant, type TenantArgs } from '@/core/db/tenant';
import type { Ctx } from '@/core/ctx';
import { invoices } from '@/modules/invoicing/schema';
import { leads, pipelines, stages } from '@/modules/crm/schema';
import { partnerContacts, partners } from '../schema';
import { mergePartners } from '../service/merge';

// Runs once the integrator has migrated the tables and RLS (TAVIO_W5_DB set).
loadDevEnv();

describe.skipIf(!process.env.TAVIO_W5_DB)('contacts merge (database)', () => {
  const db = getDb();
  const userId = randomUUID();
  const companyId = randomUUID();
  const keptId = randomUUID();
  const mergedId = randomUUID();
  const pipelineId = randomUUID();
  const stageId = randomUUID();
  const leadId = randomUUID();
  const invoiceId = randomUUID();
  const contactId = randomUUID();
  const PERMS = new Set(['*']);
  const args: TenantArgs = { userId, companyId, perms: PERMS, locale: 'en' };

  beforeAll(async () => {
    await db.insert(users).values({ id: userId, name: 'Merge test', email: `merge-${userId}@test.invalid` });
    await db.insert(companies).values({ id: companyId, legalName: 'Merge Co', displayName: 'Merge Co' });
    await db.insert(partners).values([
      { id: keptId, companyId, kind: 'individual', isCustomer: true, firstName: 'Kept', lastName: 'One', displayName: 'Kept One' },
      { id: mergedId, companyId, kind: 'individual', isCustomer: true, firstName: 'Dup', lastName: 'Two', displayName: 'Dup Two' },
    ]);
    await db.insert(pipelines).values({ id: pipelineId, companyId, name: 'Merge pipeline' });
    await db.insert(stages).values({ id: stageId, companyId, pipelineId, name: 'New', position: 0, probability: 10 });
    await db.insert(leads).values({ id: leadId, companyId, name: 'Lead', partnerId: mergedId, pipelineId, stageId, probability: 10 });
    await db.insert(invoices).values({ id: invoiceId, companyId, type: 'out_invoice', partnerId: mergedId, date: '2026-10-01' });
    await db.insert(partnerContacts).values({ id: contactId, companyId, partnerId: mergedId, name: 'Contact person' });
  });

  afterAll(async () => {
    try {
      await db.delete(invoices).where(eq(invoices.companyId, companyId));
      await db.delete(partnerContacts).where(eq(partnerContacts.companyId, companyId));
      await db.delete(leads).where(eq(leads.companyId, companyId));
      await db.delete(stages).where(eq(stages.companyId, companyId));
      await db.delete(pipelines).where(eq(pipelines.companyId, companyId));
      await db.delete(partners).where(inArray(partners.id, [keptId, mergedId]));
      await db.delete(companies).where(eq(companies.id, companyId));
    } catch {
      // audit_log rows reference the company, so cleanup can be refused.
    }
  });

  it('moves invoices and leads to the kept contact and archives the merged one', async () => {
    const res = await withTenant(args, (ctx: Ctx) => mergePartners(ctx, { keptId, mergedId }));
    expect(res.ok).toBe(true);

    const [lead] = await db.select().from(leads).where(eq(leads.id, leadId));
    const [inv] = await db.select().from(invoices).where(eq(invoices.id, invoiceId));
    const [merged] = await db.select().from(partners).where(eq(partners.id, mergedId));
    expect(lead?.partnerId).toBe(keptId);
    expect(inv?.partnerId).toBe(keptId);
    const [pc] = await db.select().from(partnerContacts).where(eq(partnerContacts.id, contactId));
    expect(pc?.partnerId).toBe(keptId);
    expect(merged?.active).toBe(false);
    expect(merged?.notes ?? '').toContain('Fusionné dans');
  });

  it('refuses a merge without the owner or admin permission', async () => {
    const res = await withTenant({ ...args, perms: new Set(['contacts.partner.delete']) }, (ctx: Ctx) =>
      mergePartners(ctx, { keptId, mergedId: keptId }),
    );
    expect(res.ok).toBe(false);
  });
});
