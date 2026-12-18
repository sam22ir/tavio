import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import { z } from 'zod';
import type { Ctx } from '@/core/ctx';
import { auditLog, memberships } from '@/core/db/schema';
import { requirePerm } from '@/core/perms';
import { err, ok, type Result } from '@/core/result';
import { partners } from '@/modules/contacts/schema';
import { messages } from '@/modules/chatter/schema';
import { leads, salesTeamMembers, salesTeams } from '../schema';
import { buildLeadWhere } from './leads';
import { dealOut, splitByShares, splitEvenly } from './split';
import { ASSIGN_PERM, leadScope, listMemberOptions } from './teams';

/** One request never touches more leads than this. */
export const MAX_ASSIGN = 500;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const assignInput = z.object({
  /** Explicit leads (the ticked rows, or the one lead of a lead page). */
  leadIds: z.array(z.string().regex(UUID_RE)).max(MAX_ASSIGN * 4).optional(),
  /** Every lead the list currently matches (same filters as the list page). */
  query: z.object({ q: z.string().max(200).optional(), filters: z.record(z.string(), z.string()) }).optional(),
  /** `user:<id>`, `team:<id>`, or `none` to clear the assignment. */
  targets: z.array(z.string().regex(/^(user|team):[0-9a-f-]{36}$|^none$/i)).min(1).max(60),
  /** Bulk runs leave won and lost leads alone. A single lead is assigned whatever its status. */
  onlyOpen: z.boolean().default(true),
  /** Percent per assignee (`u:<id>` / `t:<id>`), adding up to 100. Left out, the leads are shared out evenly. */
  shares: z.record(z.string(), z.number().int().min(0).max(100)).optional(),
});
export type AssignInput = z.input<typeof assignInput>;

export interface AssignSlot {
  userId: string | null;
  teamId: string | null;
  label: string;
}
export interface AssignPlanLine extends AssignSlot {
  count: number;
}
export interface AssignPlan {
  lines: AssignPlanLine[];
  /** Leads that will be assigned. */
  total: number;
  /** Selected leads left out because they are won or lost. */
  skipped: number;
}

export { splitEvenly };

const slotKey = (slot: AssignSlot) => (slot.userId ? `u:${slot.userId}` : `t:${slot.teamId}`);

export interface AssignTargets {
  members: { userId: string; name: string }[];
  teams: { id: string; name: string; memberIds: string[] }[];
}

/** Staff the leads can be handed to. Dealer accounts are left out: they only see leads that carry their own dealer. */
export async function listAssignTargets(ctx: Ctx): Promise<Result<AssignTargets>> {
  const perm = requirePerm(ctx, 'crm.lead.read');
  if (!perm.ok) return perm;
  const options = await listMemberOptions(ctx);
  if (!options.ok) return options;
  const staff = await ctx.tx
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(and(eq(memberships.companyId, ctx.companyId), eq(memberships.status, 'active'), isNull(memberships.dealerId)));
  const staffIds = new Set(staff.map((m) => m.userId));
  const members = options.value.filter((m) => staffIds.has(m.userId));
  const memberSet = new Set(members.map((m) => m.userId));
  const teamRows = await ctx.tx
    .select({ id: salesTeams.id, name: salesTeams.name })
    .from(salesTeams)
    .where(eq(salesTeams.companyId, ctx.companyId))
    .orderBy(asc(salesTeams.name));
  const links = await ctx.tx
    .select({ teamId: salesTeamMembers.teamId, userId: salesTeamMembers.userId })
    .from(salesTeamMembers)
    .where(eq(salesTeamMembers.companyId, ctx.companyId));
  return ok({
    members,
    teams: teamRows.map((t) => ({
      ...t,
      memberIds: links.filter((l) => l.teamId === t.id && memberSet.has(l.userId)).map((l) => l.userId),
    })),
  });
}

/**
 * Turns the chosen targets into assignee slots. A person gets their own team on the lead; a team is spread over its
 * members (each lead carries that team), or, for a team with nobody in it, the team alone. A lead never gets a
 * salesperson from a different team than its own.
 */
export function slotsFor(targets: readonly string[], dir: AssignTargets, teamOfUser: ReadonlyMap<string, string>): Result<AssignSlot[]> {
  if (targets.includes('none')) {
    return targets.length === 1 ? ok([{ userId: null, teamId: null, label: '' }]) : err('VALIDATION', 'Unassign cannot be combined with other targets');
  }
  const slots = new Map<string, AssignSlot>();
  const nameOf = new Map(dir.members.map((m) => [m.userId, m.name]));
  for (const target of targets) {
    const [kind, id = ''] = target.split(':') as [string, string];
    if (kind === 'user') {
      const name = nameOf.get(id);
      if (name === undefined) return err('VALIDATION', 'Unknown person');
      slots.set(`u:${id}`, { userId: id, teamId: teamOfUser.get(id) ?? null, label: name });
    } else {
      const team = dir.teams.find((t) => t.id === id);
      if (!team) return err('VALIDATION', 'Unknown team');
      if (team.memberIds.length === 0) slots.set(`t:${id}`, { userId: null, teamId: id, label: team.name });
      for (const userId of team.memberIds) {
        slots.set(`u:${userId}`, { userId, teamId: id, label: `${nameOf.get(userId) ?? ''} (${team.name})` });
      }
    }
  }
  return ok([...slots.values()]);
}

interface Resolved {
  slots: AssignSlot[];
  leadRows: { id: string; status: string; reference: string | null }[];
  /** How many leads each slot gets. */
  counts: number[];
  skipped: number;
}

async function resolve(ctx: Ctx, input: AssignInput): Promise<Result<Resolved>> {
  const perm = requirePerm(ctx, ASSIGN_PERM);
  if (!perm.ok) return perm;
  const parsed = assignInput.safeParse(input);
  if (!parsed.success) return err('VALIDATION', 'Invalid assignment');
  const data = parsed.data;
  if (!data.leadIds?.length && !data.query) return err('VALIDATION', 'No leads selected');

  const dir = await listAssignTargets(ctx);
  if (!dir.ok) return dir;
  const teamOfUser = new Map<string, string>();
  for (const team of dir.value.teams) for (const userId of team.memberIds) teamOfUser.set(userId, team.id);
  const slots = slotsFor(data.targets, dir.value, teamOfUser);
  if (!slots.ok) return slots;

  const scope = await leadScope(ctx);
  const picked = data.query
    ? await buildLeadWhere(ctx, { q: data.query.q ?? '', filters: data.query.filters })
    : ok(and(eq(leads.companyId, ctx.companyId), inArray(leads.id, [...new Set(data.leadIds ?? [])]), scope));
  if (!picked.ok) return picked;
  const rows = await ctx.tx
    .select({ id: leads.id, status: leads.status, reference: leads.reference })
    .from(leads)
    .leftJoin(partners, eq(partners.id, leads.partnerId))
    .where(picked.value)
    .orderBy(asc(leads.createdAt), asc(leads.id))
    .limit(MAX_ASSIGN + 1)
    .for('update', { of: leads });
  if (rows.length > MAX_ASSIGN) return err('VALIDATION', `At most ${MAX_ASSIGN} leads at a time`, { max: MAX_ASSIGN });
  const eligible = data.onlyOpen ? rows.filter((r) => r.status === 'open') : rows;
  let counts = splitEvenly(eligible.length, slots.value.length);
  if (data.shares) {
    const keys = slots.value.map(slotKey);
    const given = Object.keys(data.shares);
    const sum = Object.values(data.shares).reduce((a, b) => a + b, 0);
    if (given.length !== keys.length || !keys.every((k) => k in data.shares!) || sum !== 100) {
      return err('VALIDATION', 'Shares must cover every assignee and add up to 100');
    }
    counts = splitByShares(eligible.length, keys.map((k) => data.shares![k]!));
  }
  return ok({ slots: slots.value, leadRows: eligible, counts, skipped: rows.length - eligible.length });
}

function planOf(r: Resolved): AssignPlan {
  return {
    lines: r.slots.map((slot, i) => ({ ...slot, count: r.counts[i] ?? 0 })).filter((l) => l.count > 0),
    total: r.leadRows.length,
    skipped: r.skipped,
  };
}

/** What an assignment would do, without writing anything. */
export async function previewAssignLeads(ctx: Ctx, input: AssignInput): Promise<Result<AssignPlan>> {
  const r = await resolve(ctx, input);
  return r.ok ? ok(planOf(r.value)) : r;
}

/**
 * Hands the leads out: one UPDATE per assignee, and one bulk insert each for the audit trail and the chatter notes.
 */
export async function assignLeads(ctx: Ctx, input: AssignInput): Promise<Result<AssignPlan>> {
  const r = await resolve(ctx, input);
  if (!r.ok) return r;
  const plan = planOf(r.value);
  const { slots, leadRows, counts } = r.value;
  if (leadRows.length === 0 || slots.length === 0) return ok(plan);

  const order = dealOut(counts);
  const buckets: string[][] = slots.map(() => []);
  leadRows.forEach((lead, i) => buckets[order[i]!]!.push(lead.id));
  const now = new Date();
  for (const [i, slot] of slots.entries()) {
    const ids = buckets[i]!;
    if (ids.length === 0) continue;
    await ctx.tx
      .update(leads)
      .set({ salespersonId: slot.userId, teamId: slot.teamId, updatedAt: now })
      .where(and(eq(leads.companyId, ctx.companyId), inArray(leads.id, ids)));
  }

  const assigned = leadRows.map((lead, i) => ({ lead, slot: slots[order[i]!]! }));
  await ctx.tx.insert(auditLog).values(
    assigned.map(({ lead, slot }) => ({
      companyId: ctx.companyId,
      actorUserId: ctx.userId,
      actorType: 'user',
      action: 'assign',
      entity: 'crm.lead',
      recordId: lead.id,
      changes: { before: null, after: { salespersonId: slot.userId, teamId: slot.teamId } },
      createdBy: ctx.userId,
    })),
  );
  await ctx.tx.insert(messages).values(
    assigned.map(({ lead, slot }) => ({
      companyId: ctx.companyId,
      createdBy: ctx.userId,
      entity: 'crm.lead',
      recordId: lead.id,
      type: 'system' as const,
      body: slot.label ? `Assigned to ${slot.label}` : 'Assignment cleared',
      isInternal: false,
    })),
  );
  return ok(plan);
}
