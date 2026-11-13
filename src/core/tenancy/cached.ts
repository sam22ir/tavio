// Per-request memoised reads for server-rendered pages. React.cache scopes each entry to one request, so the
// layout, the page and any Suspense child that ask for the same thing share one round trip (and one in-flight
// promise when they render concurrently). Every argument that decides the result (the user, the active-company
// cookie value, the locale) is an explicit parameter, so the cache key is always right.
//
// Pages only. Server actions keep calling the uncached service functions: an action may change memberships,
// roles or modules and must read the fresh rows afterwards.
import { cache } from 'react';
import type { Locale } from '@/core/ctx';
import type { TenantArgs } from '@/core/db/tenant';
import type { Result } from '@/core/result';
import { getSession, type SessionUser } from '@/core/auth/session';
import { getActiveCompanyId } from './active';
import {
  companyIsDemo,
  enabledModules,
  listMyCompanies,
  loadTenantArgs,
  type CompanySummary,
} from './service';

export const cachedCompanies = cache((userId: string): Promise<CompanySummary[]> => listMyCompanies(userId));

export const cachedTenantArgs = cache(
  (userId: string, companyId: string, locale: Locale): Promise<Result<TenantArgs>> =>
    loadTenantArgs(userId, companyId, locale),
);

export const cachedEnabledModules = cache((companyId: string): Promise<string[]> => enabledModules(companyId));

export const cachedCompanyIsDemo = cache((companyId: string): Promise<boolean> => companyIsDemo(companyId));

export type ActiveTenant =
  | { status: 'no-session' }
  | { status: 'no-company'; user: SessionUser }
  | { status: 'forbidden'; message: string }
  | {
      status: 'ok';
      user: SessionUser;
      memberships: CompanySummary[];
      active: CompanySummary;
      tenant: TenantArgs;
      /** Module ids enabled for the active company. */
      enabled: string[];
    };

const resolveActiveTenantFor = cache(
  async (userId: string | null, email: string, stored: string | null, locale: Locale): Promise<ActiveTenant> => {
    if (!userId) return { status: 'no-session' };
    const user: SessionUser = { userId, email };
    // The cookie names the company the caller most likely wants, so its tenant args and modules are fetched
    // alongside the membership list instead of after it. A stale cookie just costs those two reads.
    const [memberships, guess, guessModules] = await Promise.all([
      cachedCompanies(user.userId),
      stored ? cachedTenantArgs(user.userId, stored, locale) : Promise.resolve(null),
      stored ? cachedEnabledModules(stored) : Promise.resolve(null),
    ]);
    const active = memberships.find((c) => c.id === stored) ?? memberships[0];
    if (!active) return { status: 'no-company', user };
    const tenant = active.id === stored && guess ? guess : await cachedTenantArgs(user.userId, active.id, locale);
    if (!tenant.ok) return { status: 'forbidden', message: tenant.error.message };
    const enabled = active.id === stored && guessModules ? guessModules : await cachedEnabledModules(active.id);
    return { status: 'ok', user, memberships, active, tenant: tenant.value, enabled };
  },
);

/**
 * Session, memberships, active company (cookie, else the first membership), tenant args and enabled modules.
 * Shared by the layout, loadShell, withPageCtx and any page-level component within one request.
 */
export async function resolveActiveTenant(locale: Locale): Promise<ActiveTenant> {
  const [user, stored] = await Promise.all([getSession(), getActiveCompanyId()]);
  // Primitive arguments only: React.cache compares objects by identity.
  return resolveActiveTenantFor(user?.userId ?? null, user?.email ?? '', stored, locale);
}
