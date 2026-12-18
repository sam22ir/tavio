import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { localeHref } from '../../content/nav';

interface VercelCtaProps {
  locale: string;
}

export function VercelCta({ locale }: VercelCtaProps) {
  const isAr = locale === 'ar';

  return (
    <section className="py-20 md:py-28 bg-white" id="audit">
      <div className="s-wrap">
        {/* Real photographic view of Algiers */}
        <div className="mb-10 aspect-[21/9] max-h-80 rounded-2xl overflow-hidden bg-slate-900" data-reveal>
          <Image
            src="/images/at-night-in-algiers-algeria.jpg"
            alt="Baie et lumières d’Alger la Blanche"
            width={1920}
            height={855}
            className="w-full h-full object-cover"
          />
        </div>

        {/* Closing Audit Call */}
        <div className="bg-[#0A1633] rounded-3xl p-12 md:p-20 text-white text-center" data-reveal>
          <div className="max-w-2xl mx-auto flex flex-col items-center">
            <h2 className="font-extrabold text-white text-3xl sm:text-5xl tracking-tight leading-tight mb-4">
              {isAr ? 'لندقق عمليات مؤسستكم معاً.' : 'Faisons l’audit ensemble.'}
            </h2>

            <p className="text-slate-300 text-base sm:text-lg leading-relaxed mb-8 max-w-xl">
              {isAr
                ? 'فريق ريفورا في الجزائر يحلل معكم دورة العمل من أول رسالة إلى إقفال الحسابات، ويحدد مكامن الخلل وفرص النمو مجانا.'
                : 'Nos experts à Alger étudient vos flux réels, du premier prospect WhatsApp jusqu’à la clôture comptable, et vous livrent un diagnostic concret.'}
            </p>

            <Link
              href={localeHref(locale, '/contact?type=audit')}
              className="inline-flex items-center gap-2.5 px-8 py-4 rounded-xl font-semibold text-slate-900 bg-white hover:bg-slate-100 active:scale-[0.98] transition-colors text-base"
            >
              <span>{isAr ? 'طلب تدقيق مجاني لمؤسستكم' : 'Demander un audit gratuit'}</span>
              <span aria-hidden="true" className="text-lg">{isAr ? '←' : '→'}</span>
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
