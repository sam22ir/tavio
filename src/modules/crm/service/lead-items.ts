import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Ctx } from '@/core/ctx';
import { audit } from '@/core/audit';
import { requirePerm } from '@/core/perms';
import { err, ok, type Result } from '@/core/result';
import { postMessage } from '@/modules/chatter/service';
import { leadItems, leads } from '../schema';
import { lockLead } from './leads';
import { leadScope } from './teams';

export type LeadItemRow = {
  id: string;
  name: string;
  quantity: number;
  unitPriceCents: bigint;
};

export const leadItemInput = z.object({
  name: z.string().trim().min(1).max(200),
  quantity: z.number().int().min(1).max(100_000),
  unitPriceCents: z.bigint().min(0n).max(10_000_000_000_00n),
});
export type LeadItemInput = z.infer<typeof leadItemInput>;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AUTO_TITLE = 'Facilité — ';

export async function listLeadItems(ctx: Ctx, leadId: string): Promise<Result<LeadItemRow[]>> {
  const perm = requirePerm(ctx, 'crm.lead.read');
  if (!perm.ok) return perm;
  if (!UUID_RE.test(leadId)) return err('NOT_FOUND', 'Lead not found');
  const scope = await leadScope(ctx);
  const [lead] = await ctx.tx
    .select({ id: leads.id })
    .from(leads)
    .where(and(eq(leads.companyId, ctx.companyId), eq(leads.id, leadId), scope));
  if (!lead) return err('NOT_FOUND', 'Lead not found');
  const rows = await ctx.tx
    .select({ id: leadItems.id, name: leadItems.name, quantity: leadItems.quantity, unitPriceCents: leadItems.unitPriceCents })
    .from(leadItems)
    .where(and(eq(leadItems.companyId, ctx.companyId), eq(leadItems.leadId, leadId)))
    .orderBy(asc(leadItems.position), asc(leadItems.createdAt));
  return ok(rows);
}

/**
 * After any change: expected revenue becomes the items total (a hand-typed revenue is overwritten), and an
 * auto-generated "Facilité — …" title is rebuilt from the items. Nothing changes when no item is left.
 */
async function syncLead(ctx: Ctx, leadId: string, currentName: string): Promise<void> {
  const items = await ctx.tx
    .select({ name: leadItems.name, quantity: leadItems.quantity, unitPriceCents: leadItems.unitPriceCents })
    .from(leadItems)
    .where(and(eq(leadItems.companyId, ctx.companyId), eq(leadItems.leadId, leadId)))
    .orderBy(asc(leadItems.position), asc(leadItems.createdAt));
  if (items.length === 0) return;
  const total = items.reduce((sum, i) => sum + BigInt(i.quantity) * i.unitPriceCents, 0n);
  const patch: { expectedRevenueCents: bigint; name?: string; updatedAt: Date } = {
    expectedRevenueCents: total,
    updatedAt: new Date(),
  };
  if (currentName.startsWith(AUTO_TITLE)) {
    const extra = items.length > 1 ? ` (+${items.length - 1})` : '';
    patch.name = `${AUTO_TITLE}${items[0]!.name}${extra}`.slice(0, 200);
  }
  await ctx.tx.update(leads).set(patch).where(eq(leads.id, leadId));
}

async function finish(ctx: Ctx, leadId: string, currentName: string, action: string, detail: Record<string, unknown>, note: string) {
  await syncLead(ctx, leadId, currentName);
  await audit(ctx, { entity: 'crm.lead', recordId: leadId, action, before: null, after: detail });
  const posted = await postMessage(ctx, { entity: 'crm.lead', recordId: leadId, kind: 'system', body: note });
  if (!posted.ok) throw new Error('lead item note failed');
}

export async function addLeadItem(ctx: Ctx, leadId: string, input: LeadItemInput): Promise<Result<{ id: string }>> {
  const perm = requirePerm(ctx, 'crm.lead.write');
  if (!perm.ok) return perm;
  const parsed = leadItemInput.safeParse(input);
  if (!parsed.success) return err('VALIDATION', 'Invalid product');
  const lead = await lockLead(ctx, leadId);
  if (!lead) return err('NOT_FOUND', 'Lead not found');
  const existing = await ctx.tx
    .select({ position: leadItems.position })
    .from(leadItems)
    .where(and(eq(leadItems.companyId, ctx.companyId), eq(leadItems.leadId, leadId)));
  const position = existing.reduce((m, r) => Math.max(m, r.position), -1) + 1;
  const [row] = await ctx.tx
    .insert(leadItems)
    .values({ companyId: ctx.companyId, leadId, createdBy: ctx.userId, position, ...parsed.data })
    .returning({ id: leadItems.id });
  await finish(ctx, leadId, lead.name, 'item_add', { name: parsed.data.name, quantity: parsed.data.quantity }, `Product added: ${parsed.data.name}`);
  return ok({ id: row!.id });
}

export async function updateLeadItem(ctx: Ctx, leadId: string, itemId: string, input: LeadItemInput): Promise<Result<{ id: string }>> {
  const perm = requirePerm(ctx, 'crm.lead.write');
  if (!perm.ok) return perm;
  const parsed = leadItemInput.safeParse(input);
  if (!parsed.success || !UUID_RE.test(itemId)) return err('VALIDATION', 'Invalid product');
  const lead = await lockLead(ctx, leadId);
  if (!lead) return err('NOT_FOUND', 'Lead not found');
  const updated = await ctx.tx
    .update(leadItems)
    .set({ ...parsed.data })
    .where(and(eq(leadItems.companyId, ctx.companyId), eq(leadItems.leadId, leadId), eq(leadItems.id, itemId)))
    .returning({ id: leadItems.id });
  if (updated.length === 0) return err('NOT_FOUND', 'Product not found');
  await finish(ctx, leadId, lead.name, 'item_update', { name: parsed.data.name, quantity: parsed.data.quantity }, `Product updated: ${parsed.data.name}`);
  return ok({ id: itemId });
}

export async function removeLeadItem(ctx: Ctx, leadId: string, itemId: string): Promise<Result<{ id: string }>> {
  const perm = requirePerm(ctx, 'crm.lead.write');
  if (!perm.ok) return perm;
  if (!UUID_RE.test(itemId)) return err('VALIDATION', 'Invalid product');
  const lead = await lockLead(ctx, leadId);
  if (!lead) return err('NOT_FOUND', 'Lead not found');
  const removed = await ctx.tx
    .delete(leadItems)
    .where(and(eq(leadItems.companyId, ctx.companyId), eq(leadItems.leadId, leadId), eq(leadItems.id, itemId)))
    .returning({ name: leadItems.name });
  if (removed.length === 0) return err('NOT_FOUND', 'Product not found');
  await finish(ctx, leadId, lead.name, 'item_remove', { name: removed[0]!.name }, `Product removed: ${removed[0]!.name}`);
  return ok({ id: itemId });
}
