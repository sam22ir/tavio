import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { NAV_LINKS, localeHref } from '../content/nav';
import { RevoraLogo } from './brand/RevoraLogo';
import { LocaleSwitcher } from './LocaleSwitcher';
import { SessionCtas, SessionMobileMenu } from './SessionCtas';

/**
 * Plain bar on the page ground: wordmark, a few links, one action. No chrome, no shadow.
 * One line of links from the xl breakpoint; below it, the links move into the drawer menu.
 * Prerendered: the session check ("Open app" vs log-in and sign-up) runs client-side in SessionCtas.
 */
export async function SiteHeader({ locale }: { locale: string }) {
  const t = await getTranslations('site');
  const links = NAV_LINKS.map((l) => ({ label: t(`nav.${l.key}`), href: localeHref(locale, l.href) }));
  const loginHref = localeHref(locale, '/login');
  const auditHref = localeHref(locale, '/contact?type=audit');
  const appHref = localeHref(locale, '/dashboard');

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md">
      <div className="s-wrap flex items-center gap-3 py-3.5">
        <Link href={`/${locale}`} aria-label={t('brand.name')} className="flex shrink-0 items-center">
          <RevoraLogo className="w-[132px]" />
        </Link>

        <nav aria-label={t('nav.mainLabel')} className="ms-8 hidden items-center gap-6 xl:flex">
          {links.map((link) => (
            <Link key={link.href} href={link.href} className="s-navlink whitespace-nowrap text-[1rem]">
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="ms-auto hidden items-center gap-4 whitespace-nowrap xl:flex">
          <LocaleSwitcher />
          <SessionCtas
            loginHref={loginHref}
            loginLabel={t('nav.login')}
            auditHref={auditHref}
            auditLabel={t('nav.requestAudit')}
            appHref={appHref}
            appLabel={t('nav.openApp')}
          />
        </div>

        <div className="ms-auto xl:hidden">
          <SessionMobileMenu
            links={links}
            loginHref={loginHref}
            loginLabel={t('nav.login')}
            startHref={auditHref}
            startLabel={t('nav.requestAudit')}
            appHref={appHref}
            appLabel={t('nav.openApp')}
            labels={{ open: t('nav.openMenu'), title: t('nav.menuTitle'), description: t('brand.tagline') }}
          />
        </div>
      </div>
    </header>
  );
}
