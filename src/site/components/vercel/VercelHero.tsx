import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { screenSrc } from '../DeviceFrame';
import { localeHref } from '../../content/nav';

interface VercelHeroProps {
  locale: string;
  t: {
    heroTitle: string;
    heroSubtitle: string;
    requestAudit: string;
    explorePlatform: string;
  };
}

export function VercelHero({ locale, t }: VercelHeroProps) {
  const isAr = locale === 'ar';

  return (
    <section className="relative pt-16 pb-20 md:pt-24 md:pb-28 overflow-hidden bg-white">
      <div className="s-wrap relative z-10 flex flex-col items-center text-center">
        {/* Main Display Headline (1 to 2 lines maximum at every width, solid ink, no styled accent word) */}
        <h1
          className="max-w-3xl font-extrabold tracking-tight text-slate-900 text-4xl sm:text-6xl md:text-7xl leading-[1.02] mb-6"
          data-reveal
        >
          {isAr ? 'النمو منظومة متكاملة.' : 'La croissance est un système.'}
        </h1>

        {/* Clear Subtitle answering the visitor's first question plainly */}
        <p
          className="max-w-2xl text-slate-600 text-lg sm:text-xl font-normal leading-relaxed mb-10"
          data-reveal
        >
          {isAr
            ? 'المنظومة السحابية الموحدة للشركات الجزائرية : إدارة الزبائن، البيع بالتقسيط والمرابحة، الفوترة مع الطابع الجبائي والمحاسبة المالية SCF دون إعادة إدخال.'
            : 'L’ERP unifié des entreprises algériennes : CRM omnicanal, vente à crédit Mourabaha, facturation avec timbre fiscal et comptabilité SCF sans ressaisie.'}
        </p>

        {/* Primary and Secondary Actions - Flat buttons, no resting shadows */}
        <div className="flex flex-wrap items-center justify-center gap-4 mb-14" data-reveal>
          <Link
            href={localeHref(locale, '/contact?type=audit')}
            className="inline-flex items-center gap-2.5 px-7 py-4 rounded-xl font-semibold text-white bg-[#08409D] hover:bg-[#06337E] active:scale-[0.98] transition-colors text-base"
          >
            <span>{t.requestAudit}</span>
            <span aria-hidden="true" className="text-lg">{isAr ? '←' : '→'}</span>
          </Link>

          <a
            href="#modules"
            className="inline-flex items-center gap-2 px-6 py-4 rounded-xl font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 active:scale-[0.98] transition-colors text-base"
          >
            <span>{isAr ? 'استكشف الوحدات العشرين' : 'Explorer la plateforme'}</span>
          </a>
        </div>

        {/* Hero Product Window with data-ui attribute */}
        <div className="w-full max-w-5xl relative mt-2" data-ui="true">
          {/* Authentic Algerian Operations Event Badges */}
          <div className="hidden sm:flex absolute -top-4 start-6 z-20 items-center gap-2 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs text-slate-700">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            <span className="font-semibold text-slate-800">
              {isAr ? 'قسط CCP محصل : 35 000 دج · باب الزوار' : 'Traite CCP encaissée · 35 000 DZD · Bab Ezzouar'}
            </span>
          </div>

          <div className="hidden sm:flex absolute -bottom-4 end-6 z-20 items-center gap-2 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs text-slate-700">
            <span className="font-bold text-[#08409D]">SCF</span>
            <span className="font-semibold text-slate-800">
              {isAr ? 'فاتورة #0814 · الطابع الجبائي 1% والرسم 19%' : 'Facture #0814 · Timbre fiscal & TVA validés'}
            </span>
          </div>

          {/* Genuine Software Window */}
          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 flex items-center justify-between text-xs text-slate-500">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-slate-200" />
                <span className="w-3 h-3 rounded-full bg-slate-200" />
                <span className="w-3 h-3 rounded-full bg-slate-200" />
              </div>
              <div className="text-slate-600 font-medium">
                app.revora.dz / tableau-de-bord
              </div>
              <div className="flex items-center gap-1.5 text-slate-600">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                <span>{isAr ? 'مؤسسة البركة، سطيف · SCF' : 'Électroménager El Baraka, Sétif · SCF'}</span>
              </div>
            </div>

            <div className="bg-slate-100">
              <Image
                src={screenSrc('dashboard', locale)}
                alt="Revora CRM Unified Dashboard"
                width={1440}
                height={900}
                priority
                className="w-full h-auto object-cover"
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
