import { and, eq, isNull, sql } from 'drizzle-orm';
import { audit } from '@/core/audit';
import type { Ctx } from '@/core/ctx';
import { requirePerm } from '@/core/perms';
import { ok, type Result } from '@/core/result';
import { listMembers } from '@/core/tenancy/members';
import { employees } from '../schema';

export interface TeamMemberToAdd {
  userId: string;
  name: string;
  email: string;
  roleKey: string;
}

/** "DJEMAI Baha" (surname first, in capitals) and "Baha Djemai" both split sensibly. A single word is the first name. */
export function splitName(full: string): { firstName: string; lastName: string } {
  const parts = full.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: '-', lastName: '-' };
  if (parts.length === 1) return { firstName: parts[0]!, lastName: '-' };
  const shouted = (w: string) => w.length > 1 && w === w.toUpperCase() && w !== w.toLowerCase();
  // Leading capitalised words are the surname ("OULD HAMOUDA Sid Ali"), as long as a first name follows.
  let n = 0;
  while (n < parts.length && shouted(parts[n]!)) n += 1;
  if (n > 0 && n < parts.length) return { firstName: parts.slice(n).join(' '), lastName: parts.slice(0, n).join(' ') };
  return { firstName: parts[0]!, lastName: parts.slice(1).join(' ') };
}

/** Active team members who have no employee record yet. Dealer accounts are partners, not staff, so they are left out. */
export async function listTeamNotInHr(ctx: Ctx): Promise<Result<TeamMemberToAdd[]>> {
  const perm = requirePerm(ctx, 'hr.employee.read');
  if (!perm.ok) return perm;
  const members = (await listMembers(ctx.companyId)).filter((m) => m.roleKey !== 'dealer');
  const existing = await ctx.tx
    .select({ userId: employees.userId, email: employees.email })
    .from(employees)
    .where(eq(employees.companyId, ctx.companyId));
  const linkedUsers = new Set(existing.map((e) => e.userId).filter((v): v is string => !!v));
  const knownEmails = new Set(existing.map((e) => e.email?.toLowerCase()).filter((v): v is string => !!v));
  return ok(
    members
      .filter((m) => !linkedUsers.has(m.userId) && !knownEmails.has(m.email.toLowerCase()))
      .map((m) => ({ userId: m.userId, name: m.name, email: m.email, roleKey: m.roleKey })),
  );
}

/**
 * Creates an employee record for each given team member, linked to their login (so they can check in themselves).
 * An existing employee with the same email and no login is linked instead of duplicated.
 */
export async function addTeamToHr(ctx: Ctx, userIds: readonly string[]): Promise<Result<{ created: number; linked: number }>> {
  const perm = requirePerm(ctx, 'hr.employee.write');
  if (!perm.ok) return perm;
  const wanted = new Set(userIds);
  const members = (await listMembers(ctx.companyId)).filter((m) => wanted.has(m.userId) && m.roleKey !== 'dealer');
  let created = 0;
  let linked = 0;
  for (const m of members) {
    const [byUser] = await ctx.tx
      .select({ id: employees.id })
      .from(employees)
      .where(and(eq(employees.companyId, ctx.companyId), eq(employees.userId, m.userId)));
    if (byUser) continue;
    const [byEmail] = await ctx.tx
      .select({ id: employees.id })
      .from(employees)
      .where(
        and(eq(employees.companyId, ctx.companyId), isNull(employees.userId), sql`lower(${employees.email}) = ${m.email.toLowerCase()}`),
      );
    if (byEmail) {
      await ctx.tx.update(employees).set({ userId: m.userId, updatedAt: new Date() }).where(eq(employees.id, byEmail.id));
      await audit(ctx, { entity: 'hr.employee', recordId: byEmail.id, action: 'update', after: { userId: m.userId } });
      linked += 1;
      continue;
    }
    const { firstName, lastName } = splitName(m.name);
    const [row] = await ctx.tx
      .insert(employees)
      .values({ companyId: ctx.companyId, createdBy: ctx.userId, userId: m.userId, firstName, lastName, email: m.email, active: true })
      .returning({ id: employees.id });
    if (row) {
      await audit(ctx, { entity: 'hr.employee', recordId: row.id, action: 'create', after: { firstName, lastName, userId: m.userId } });
      created += 1;
    }
  }
  return ok({ created, linked });
}
