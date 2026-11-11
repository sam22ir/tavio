'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { CircleCheckBig, House, Search } from 'lucide-react';
import { AccountMenu } from '@/ui/shell/account-menu';
import { appIcon, PILLAR_COLOR } from '@/ui/shell/app-icons';
import { openCommandSearch } from '@/ui/shell/command-search';
import { currentAppFor } from '@/ui/shell/current-app';
import { groupApps } from '@/ui/shell/nav-groups';
import { useSidebarCollapsed } from '@/ui/shell/sidebar-state';
import type { ShellApp, ShellCompany } from '@/ui/shell/load-shell';
import { Separator } from '@/ui/primitives/separator';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';

export interface AppSidebarProps {
  apps: ShellApp[];
  companies: ShellCompany[];
  activeCompanyId: string;
  companyName: string;
  email: string;
}

/**
 * Sidebar: the company and search at the top, the dashboard, every enabled app grouped by pillar (the current app lists
 * its menus underneath), and the account menu at the bottom. The header toggle collapses it to icons. Desktop only (the
 * phone menu in the top bar covers small screens). It sits at the inline start, so it moves to the right in Arabic.
 */
export function AppSidebar({ apps, companies, activeCompanyId, companyName, email }: AppSidebarProps) {
  const t = useTranslations('shell');
  const tSearch = useTranslations('ai_search');
  const tAll = useTranslations();
  const locale = useLocale();
  const pathname = usePathname();
  const [collapsed] = useSidebarCollapsed();

  const labelOf = (key: string) => (tAll.has(key) ? tAll(key) : key);
  const current = currentAppFor(apps, pathname);
  const dashboardHref = `/${locale}/dashboard`;
  const tasksHref = `/${locale}/tasks`;
  const groups = groupApps(apps);

  const ROW = `flex h-9 shrink-0 items-center gap-3 rounded-lg text-sm transition-colors ${FOCUS} ${collapsed ? 'w-9 justify-center' : 'px-2'}`;
  const IDLE = 'text-foreground hover:bg-default';
  const ACTIVE = 'bg-accent-soft font-medium text-accent';

  const item = (key: string, href: string, label: string, Icon: ReturnType<typeof appIcon>, state: 'idle' | 'active' | 'open', color?: string) => (
    <Link
      key={key}
      href={href}
      aria-label={collapsed ? label : undefined}
      title={collapsed ? label : undefined}
      aria-current={state === 'active' ? 'page' : undefined}
      className={`${ROW} ${state === 'active' ? ACTIVE : state === 'open' ? 'font-medium text-foreground hover:bg-default' : IDLE}`}
    >
      <span className="flex size-5 shrink-0 items-center justify-center">
        <Icon aria-hidden="true" className="size-4" style={state !== 'active' && color ? { color } : undefined} />
      </span>
      {collapsed ? null : <span className="truncate">{label}</span>}
    </Link>
  );

  return (
    <aside
      aria-label={t('nav.title')}
      className={`sticky top-0 hidden h-dvh shrink-0 flex-col border-e bg-surface md:flex print:hidden ${collapsed ? 'w-14 items-center' : 'w-60'}`}
    >
      <div className={`flex h-12 shrink-0 items-center gap-1 ${collapsed ? 'justify-center' : 'px-3'}`}>
        <Link
          href={dashboardHref}
          aria-label={collapsed ? companyName : undefined}
          title={collapsed ? companyName : undefined}
          className={`flex h-9 min-w-0 items-center gap-2.5 rounded-lg ${FOCUS} ${collapsed ? 'w-9 justify-center' : 'flex-1 px-1.5'}`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/revora-mark-blue.svg" alt="" width={22} height={22} className="size-[22px] shrink-0" />
          {collapsed ? null : <span className="truncate text-sm font-semibold">{companyName}</span>}
        </Link>
        {collapsed ? null : (
          <button
            type="button"
            onClick={openCommandSearch}
            aria-label={tSearch('palette.button')}
            title={tSearch('palette.button')}
            className={`flex size-8 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-default hover:text-foreground ${FOCUS}`}
          >
            <Search aria-hidden="true" className="size-4" />
          </button>
        )}
      </div>

      <nav
        aria-label={t('nav.title')}
        className={`flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto pt-2 pb-3 [scrollbar-width:none] ${collapsed ? 'items-center' : 'px-3'}`}
      >
        {collapsed ? (
          <button
            type="button"
            onClick={openCommandSearch}
            aria-label={tSearch('palette.button')}
            title={tSearch('palette.button')}
            className={`${ROW} text-muted hover:bg-default hover:text-foreground`}
          >
            <Search aria-hidden="true" className="size-4" />
          </button>
        ) : null}
        {item('home', dashboardHref, t('nav.dashboard'), House, pathname === dashboardHref ? 'active' : 'idle')}
        {item('tasks', tasksHref, t('nav.tasks'), CircleCheckBig, pathname === tasksHref ? 'active' : 'idle')}
        {groups.map((g) => (
          <div key={g.pillar ?? 'settings'} className={`flex shrink-0 flex-col gap-0.5 ${collapsed ? 'items-center' : ''}`}>
            {collapsed ? (
              <div aria-hidden="true" className="my-2 h-px w-6 bg-separator" />
            ) : (
              <p className="mt-3 px-2 py-1.5 text-xs font-medium text-muted">
                {g.pillar ? t(`pillars.${g.pillar}`) : t('nav.settings')}
              </p>
            )}
            {g.apps.map((app) => {
              const isCurrent = current?.app.id === app.id;
              const showMenus = isCurrent && !collapsed && app.tabs.length > 1;
              return (
                <div key={app.id} className="flex flex-col gap-0.5">
                  {item(
                    app.id,
                    app.href,
                    labelOf(app.label),
                    appIcon(app.icon),
                    showMenus ? 'open' : isCurrent ? 'active' : 'idle',
                    g.pillar ? PILLAR_COLOR[g.pillar] : undefined,
                  )}
                  {showMenus ? (
                    <div className="ms-[18px] flex flex-col gap-0.5 border-s ps-2.5">
                      {app.tabs.map((tab) => {
                        const active = tab.href === current.activeHref;
                        return (
                          <Link
                            key={tab.href}
                            href={tab.href}
                            aria-current={active ? 'page' : undefined}
                            className={`flex h-8 items-center rounded-lg px-2 text-[13px] transition-colors ${FOCUS} ${
                              active ? ACTIVE : 'text-muted hover:bg-default hover:text-foreground'
                            }`}
                          >
                            <span className="truncate">{labelOf(tab.label)}</span>
                          </Link>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        ))}
      </nav>

      <Separator />
      <div className={`shrink-0 py-2 ${collapsed ? '' : 'px-3'}`}>
        <AccountMenu
          email={email}
          companies={companies}
          activeCompanyId={activeCompanyId}
          trigger={collapsed ? 'avatar' : 'row'}
          side="top"
        />
      </div>
    </aside>
  );
}
