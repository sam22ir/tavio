import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { sql } from 'drizzle-orm';
import type { Locale } from '@/core/ctx';
import { withTenant } from '@/core/db/tenant';
import { memberships } from '@/core/db/schema/tenancy';
import { resolveActiveTenant } from '@/core/tenancy/cached';
import { dealerMayRenderPage } from '@/core/tenancy/dealer-guard';
import { partners } from '@/modules/contacts/schema';
import { products } from '@/modules/products/schema';
import { saleOrders } from '@/modules/sales/schema';
import { creditContracts } from '@/modules/credit_sales/schema';
import { cookies } from 'next/headers';
import { ChecklistHideButton } from './checklist-hide-button';
import { CHECKLIST_HIDDEN_COOKIE } from './checklist-cookie';

/**
 * First-steps list for the active company. All steps are checked by one statement of scalar counts.
 * Renders nothing when the user has no company.
 */
export async function GettingStartedChecklist({ locale }: { locale: Locale }) {
  if ((await cookies()).get(CHECKLIST_HIDDEN_COOKIE)?.value === '1') return null;
  // Memoised per request: shares the layout's session, membership and tenant lookups (no repeat round trips).
  const resolved = await resolveActiveTenant(locale);
  if (resolved.status !== 'ok' || !dealerMayRenderPage(resolved.tenant.dealerId, false)) return null;
  const companyId = resolved.tenant.companyId;
  const t = await getTranslations('onboarding');

  const flags = await withTenant(resolved.tenant, async (ctx) => {
    const result = await ctx.tx.execute(sql`select
      (select count(*) from ${products} where ${products.companyId} = ${companyId}) as products,
      (select count(*) from ${partners} where ${partners.companyId} = ${companyId} and ${partners.isCustomer} = true) as customers,
      (select count(*) from ${saleOrders} where ${saleOrders.companyId} = ${companyId}) as sales,
      (select count(*) from ${creditContracts} where ${creditContracts.companyId} = ${companyId}) as contracts,
      (select count(*) from ${memberships} where ${memberships.companyId} = ${companyId} and ${memberships.status} = 'active') as team`);
    const row = result.rows[0] as Record<string, unknown> | undefined;
    return {
      product: Number(row?.products ?? 0) > 0,
      customer: Number(row?.customers ?? 0) > 0,
      sale: Number(row?.sales ?? 0) + Number(row?.contracts ?? 0) > 0,
      team: Number(row?.team ?? 0) > 1,
    };
  });

  const items = [
    { key: 'product', href: `/${locale}/products/new`, done: flags.product },
    { key: 'customer', href: `/${locale}/contacts/new`, done: flags.customer },
    { key: 'sale', href: `/${locale}/sales/new`, done: flags.sale },
    { key: 'team', href: `/${locale}/settings/team`, done: flags.team },
  ] as const;
  const done = items.filter((i) => i.done).length;
  if (done === items.length) return null;

  return (
    <section className="flex flex-col gap-3 rounded-2xl border bg-card p-4 text-card-foreground">
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-semibold">{t('checklist.title')}</h2>
          <p className="text-sm text-muted">{t('checklist.progress', { done, total: items.length })}</p>
        </div>
        <ChecklistHideButton />
      </div>
      <ul className="flex flex-col gap-2">
        {items.map((item) => (
          <li key={item.key}>
            <Link href={item.href} className="flex items-center gap-3 rounded-lg px-2 py-2 text-sm hover:bg-default">
              <span
                aria-hidden="true"
                className={`flex size-5 shrink-0 items-center justify-center rounded-full border ${
                  item.done ? 'border-primary bg-primary' : 'border-muted-foreground/40'
                }`}
              />
              <span className={item.done ? 'text-muted line-through' : ''}>{t(`checklist.${item.key}`)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
