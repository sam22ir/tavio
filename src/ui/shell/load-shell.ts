import { redirect } from 'next/navigation';
import type { TenantArgs } from '@/core/db/tenant';
import type { Locale } from '@/core/ctx';
import type { AppPillar } from '@/core/modules/define';
import { modules } from '@/core/modules/registry.generated';
import { can } from '@/core/perms';
import { cache } from 'react';
import { resolveActiveTenant } from '@/core/tenancy/cached';
import { dealerMayRenderPage, dealerMayShowApp, DEALER_HOME_PATH } from '@/core/tenancy/dealer-guard';

export interface ShellCompany {
  id: string;
  name: string;
  isDemo: boolean;
}

export interface ShellNavItem {
  href: string;
  label: string;
}

/** A launcher app: one enabled module with at least one permitted menu. `label` is an i18n key. */
export interface ShellApp {
  id: string;
  label: string;
  icon: string;
  pillar: AppPillar;
  order: number;
  href: string;
  tabs: ShellNavItem[];
}

export interface ShellData {
  email: string;
  companies: ShellCompany[];
  active: ShellCompany;
  tenant: TenantArgs;
  apps: ShellApp[];
  /** Module ids enabled for the active company. */
  enabledModules: ReadonlySet<string>;
}

const buildShell = cache(async (locale: Locale): Promise<ShellData | { redirect: string }> => {
  const resolved = await resolveActiveTenant(locale);
  if (resolved.status === 'no-session') return { redirect: `/${locale}/login` };
  if (resolved.status === 'no-company') return { redirect: `/${locale}/onboarding` };
  if (resolved.status === 'forbidden') throw new Error(resolved.message);
  const { user, memberships, active, tenant } = resolved;
  const enabled = new Set(resolved.enabled);
  const apps: ShellApp[] = [];
  for (const m of modules) {
    if (!enabled.has(m.id) || !m.app) continue;
    if (!dealerMayShowApp(tenant.dealerId, m.id)) continue;
    const tabs = m.menus
      .map((menu) => ({ menu, order: menu.order ?? 0 }))
      .filter(({ menu }) => !menu.perm || can(tenant.perms, menu.perm))
      .sort((a, b) => a.order - b.order)
      .map(({ menu }) => ({ href: `/${locale}${menu.href}`, label: menu.label }));
    const first = tabs[0];
    if (!first) continue;
    apps.push({
      id: m.id,
      label: m.app.label,
      icon: m.app.icon,
      pillar: m.app.pillar,
      order: m.app.order,
      href: first.href,
      tabs,
    });
  }
  apps.sort((a, b) => a.order - b.order);

  return {
    email: user.email,
    companies: memberships.map((c) => ({ id: c.id, name: c.name, isDemo: c.isDemo })),
    active: { id: active.id, name: active.name, isDemo: active.isDemo },
    tenant,
    apps,
    enabledModules: enabled,
  };
});

/**
 * Resolves session, companies, active company, tenant args and module menus for the (app) layout and pages.
 * Redirects to login without a session, and to onboarding without companies. A dealer tenant is sent to the products
 * list unless the caller passes allowDealer (the layout does, so it can render; each page decides for itself).
 * The result is memoised per request, so the layout and the page share one computation.
 */
export async function loadShell(locale: Locale, opts: { allowDealer?: boolean } = {}): Promise<ShellData> {
  const shell = await buildShell(locale);
  if ('redirect' in shell) redirect(shell.redirect);
  if (!dealerMayRenderPage(shell.tenant.dealerId, opts.allowDealer === true)) redirect(`/${locale}${DEALER_HOME_PATH}`);
  return shell;
}
