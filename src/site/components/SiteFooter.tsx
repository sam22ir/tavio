import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { FOOTER_COLUMNS, localeHref } from '../content/nav';
import { LocaleSwitcher } from './LocaleSwitcher';
import { RevoraLogo } from './brand/RevoraLogo';

/**
 * Designed close on the night field: the tagline and link columns on top, then the Revora name
 * returning at full width. WhatsApp contact stays hidden when NEXT_PUBLIC_CONTACT_WHATSAPP is unset.
 */
export async function SiteFooter({ locale }: { locale: string }) {
  const t = await getTranslations('site');
  const whatsapp = process.env.NEXT_PUBLIC_CONTACT_WHATSAPP?.replace(/\D/g, '');
  const year = new Date().getFullYear();

  return (
    <footer className="s-night">
      <div className="s-wrap flex flex-col gap-20 pb-8 pt-20 md:pt-28">
        <div className="grid grid-cols-2 gap-x-6 gap-y-12 md:grid-cols-12">
          <div className="col-span-2 flex flex-col items-start gap-5 md:col-span-3">
            <p className="s-lead max-w-[22ch]">{t('footer.tagline')}</p>
            <LocaleSwitcher className="!bg-white !text-[color:var(--s-night)] !rounded-none" />
            {whatsapp ? (
              <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noopener noreferrer" className="text-[1.125rem] font-semibold underline underline-offset-4">
                {t('footer.whatsapp')}
              </a>
            ) : null}
          </div>
          <div className="col-span-2 grid grid-cols-2 gap-x-6 gap-y-12 md:col-span-9 md:grid-cols-3 lg:grid-cols-5">
          {FOOTER_COLUMNS.map((col) => (
            <nav
              key={col.titleKey}
              aria-label={t(`footer.${col.titleKey}`)}
              className="flex flex-col gap-3 text-[1.125rem]"
            >
              <p className="font-semibold">{t(`footer.${col.titleKey}`)}</p>
              {col.links.map((link) => (
                <Link key={link.href} href={localeHref(locale, link.href)} className="s-muted transition-colors hover:text-white">
                  {t(`footer.links.${link.key}`)}
                </Link>
              ))}
            </nav>
          ))}
          </div>
        </div>
        <RevoraLogo tone="white" className="w-full" />
        <div className="flex flex-col gap-2">
          <p className="text-[1rem] s-muted">
            © {year} {t('brand.name')}. {t('footer.rights')}
          </p>
          <p className="text-xs text-slate-400">
            Photographies : <a href="https://commons.wikimedia.org/wiki/File:At_night_in_Algiers,_Algeria.jpg" target="_blank" rel="noopener noreferrer" className="underline hover:text-white">Alger la nuit</a> (Muhammed amine benloulou, CC BY-SA 4.0) ; <a href="https://commons.wikimedia.org/wiki/File:Algiers_Montage.png" target="_blank" rel="noopener noreferrer" className="underline hover:text-white">Alger Montage</a> (Dolphin Jedi, CC BY-SA 3.0).
          </p>
        </div>
      </div>
    </footer>
  );
}
