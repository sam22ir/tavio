import '@/modules/event-handlers';
import { getLocale } from 'next-intl/server';
import { redirect } from 'next/navigation';
import type { Ctx, Locale } from '@/core/ctx';
import { resolveActiveTenant } from '@/core/tenancy/cached';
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

  // Memoised per request: the layout, loadShell and every withPageCtx call on the page share one resolution.
  const resolved = await resolveActiveTenant(locale);
  if (resolved.status === 'no-session') redirect(`/${locale}/login`);
  if (resolved.status === 'no-company') redirect(`/${locale}/onboarding`);
  if (resolved.status === 'forbidden') throw new Error(resolved.message);
  if (!dealerMayRenderPage(resolved.tenant.dealerId, opts.allowDealer === true)) redirect(`/${locale}${DEALER_HOME_PATH}`);

  return withTenant(resolved.tenant, fn);
}
