import { setRequestLocale } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';
import { routing, type Locale } from '@/i18n/routing';
import { loadShell } from '@/ui/shell/load-shell';
import { AppSidebar } from '@/ui/shell/app-sidebar';
import { TopBar } from '@/ui/shell/top-bar';
import { Toaster } from '@/ui/primitives/sonner';

// Every page here reads the session; never prerender at build time.
export const dynamic = 'force-dynamic';

// Module pages read the session and tenant data, so they block navigation by design.

export default async function AppLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  // allowDealer: the layout renders for dealers; each page decides whether a dealer may see it (see loadShell).
  const shell = await loadShell(locale as Locale, { allowDealer: true });

  return (
    <div className="app-shell flex min-h-dvh print:block">
      <AppSidebar
        apps={shell.apps}
        companies={shell.companies}
        activeCompanyId={shell.active.id}
        companyName={shell.active.name}
        email={shell.email}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          apps={shell.apps}
          companies={shell.companies}
          activeCompanyId={shell.active.id}
          email={shell.email}
        />
        <main className="w-full flex-1 p-4 md:p-6 print:p-0">{children}</main>
      </div>
      <Toaster />
    </div>
  );
}
