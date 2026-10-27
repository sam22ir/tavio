import '@/modules/event-handlers';
import { getLocale } from 'next-intl/server';
import { redirect } from 'next/navigation';
import type { Ctx, Locale } from '@/core/ctx';
import { requireUser } from '@/core/auth/session';
import { getActiveCompanyId } from '@/core/tenancy/active';
import { listMyCompanies, loadTenantArgs } from '@/core/tenancy/service';
import { withTenant } from '@/core/db/tenant';
import { dealerMayRenderPage, DEALER_HOME_PATH } from '@/core/tenancy/dealer-guard';

/**
 * Builds a tenant ctx for a server component or page. Resolves the session, the active company
 * (falls back to the first membership when the cookie is missing or invalid) and the tenant,
 * and redirects to login or onboarding when needed. A dealer user is redirected to the products list unless the page
 * passes allowDealer, which only the products pages do.
 */
export async function withPageCtx<T>(
  fn: (ctx: Ctx) => Promise<T>,
  opts: { allowDealer?: boolean } = {},
): Promise<T> {
  const locale = (await getLocale()) as Locale;

  const user = await requireUser();
  if (!user.ok) redirect(`/${locale}/login`);

  const memberships = await listMyCompanies(user.value.userId);
  if (memberships.length === 0) redirect(`/${locale}/onboarding`);

  const stored = await getActiveCompanyId();
  const active = memberships.find((c) => c.id === stored) ?? memberships[0]!;

  const args = await loadTenantArgs(user.value.userId, active.id, locale);
  if (!args.ok) throw new Error(args.error.message);
  if (!dealerMayRenderPage(args.value.dealerId, opts.allowDealer === true)) redirect(`/${locale}${DEALER_HOME_PATH}`);

  return withTenant(args.value, fn);
}
