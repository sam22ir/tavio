'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Bell, PanelLeft } from 'lucide-react';
import { MobileNav } from '@/ui/shell/mobile-nav';
import { AccountMenu } from '@/ui/shell/account-menu';
import { CommandSearch } from '@/ui/shell/command-search';
import { currentAppFor } from '@/ui/shell/current-app';
import { useSidebarCollapsed } from '@/ui/shell/sidebar-state';
import type { ShellApp, ShellCompany } from '@/ui/shell/load-shell';

export { currentAppFor };

export interface TopBarProps {
  apps: ShellApp[];
  companies: ShellCompany[];
  activeCompanyId: string;
  email: string;
}

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';
// 44px touch target on phones, compact next to the sidebar on desktop.
const ICON_BUTTON = `size-11 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-default hover:text-foreground md:size-8 ${FOCUS}`;

/**
 * Top bar: the sidebar toggle, then where you are (app, then the open menu), then notifications. The sidebar already
 * lists the current app's menus, so the menu strip under the bar shows only when the sidebar does not: on phones, and
 * on desktop while the sidebar is collapsed. Phones also get the app drawer, search and the account menu here.
 */
export function TopBar({ apps, companies, activeCompanyId, email }: TopBarProps) {
  const t = useTranslations('shell');
  const tAll = useTranslations();
  const locale = useLocale();
  const pathname = usePathname();
  const [collapsed, toggleSidebar] = useSidebarCollapsed();
  const labelOf = (key: string) => (tAll.has(key) ? tAll(key) : key);
  const current = currentAppFor(apps, pathname);
  const dashboardHref = `/${locale}/dashboard`;
  const activeTab = current && current.app.tabs.length > 1 ? current.app.tabs.find((tab) => tab.href === current.activeHref) : undefined;
  const tasksHref = `/${locale}/tasks`;
  const title = current
    ? labelOf(current.app.label)
    : pathname === dashboardHref
      ? t('nav.dashboard')
      : pathname === tasksHref
        ? t('nav.tasks')
        : t('appName');

  return (
    <header className="sticky top-0 z-20 border-b bg-surface print:hidden">
      <div className="flex h-12 items-center gap-1 px-1.5 md:gap-2 md:px-4">
        <MobileNav apps={apps} className="md:hidden" />
        <button
          type="button"
          onClick={toggleSidebar}
          aria-label={collapsed ? t('nav.expand') : t('nav.collapse')}
          title={collapsed ? t('nav.expand') : t('nav.collapse')}
          aria-pressed={!collapsed}
          className={`hidden md:flex ${ICON_BUTTON}`}
        >
          <PanelLeft aria-hidden="true" className="size-4 rtl:-scale-x-100" />
        </button>
        <div aria-hidden="true" className="mx-1 hidden h-4 w-px bg-separator md:block" />
        <p className="flex min-w-0 items-center gap-2 text-sm">
          {current && activeTab ? (
            <>
              <Link href={current.app.href} className={`hidden shrink-0 rounded-sm text-muted hover:text-foreground sm:inline ${FOCUS}`}>
                {title}
              </Link>
              <span aria-hidden="true" className="hidden text-muted sm:inline">
                /
              </span>
              <span className="truncate font-medium">{labelOf(activeTab.label)}</span>
            </>
          ) : (
            <span className="truncate font-medium">{title}</span>
          )}
        </p>
        <div className="ms-auto flex items-center gap-1">
          <CommandSearch className={`flex md:hidden ${ICON_BUTTON}`} />
          <Link href={dashboardHref} aria-label={t('nav.notifications')} title={t('nav.notifications')} className={`flex ${ICON_BUTTON}`}>
            <Bell aria-hidden="true" className="size-5 md:size-4" />
          </Link>
          <div className="md:hidden">
            <AccountMenu email={email} companies={companies} activeCompanyId={activeCompanyId} />
          </div>
        </div>
      </div>
      {current && current.app.tabs.length > 1 ? (
        <nav aria-label={t('nav.tabs')} className={`border-t px-3 py-1.5 md:px-4 ${collapsed ? '' : 'md:hidden'}`}>
          <div className="flex gap-1 overflow-x-auto [scrollbar-width:none]">
            {current.app.tabs.map((tab) => {
              const active = tab.href === current.activeHref;
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  aria-current={active ? 'page' : undefined}
                  className={`flex h-9 shrink-0 items-center rounded-lg px-3 text-sm whitespace-nowrap transition-colors md:h-8 ${FOCUS} ${
                    active ? 'bg-accent-soft font-medium text-accent' : 'text-muted hover:bg-default hover:text-foreground'
                  }`}
                >
                  {labelOf(tab.label)}
                </Link>
              );
            })}
          </div>
        </nav>
      ) : null}
    </header>
  );
}
