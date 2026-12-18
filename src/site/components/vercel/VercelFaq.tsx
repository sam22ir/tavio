import React from 'react';

interface FaqItem {
  question: string;
  answer: string;
}

interface VercelFaqProps {
  locale: string;
  items: FaqItem[];
}

export function VercelFaq({ locale, items }: VercelFaqProps) {
  const isAr = locale === 'ar';

  return (
    <section className="py-20 md:py-28 bg-white" id="faq">
      <div className="s-wrap max-w-4xl mx-auto">
        <div className="text-center mb-16" data-reveal>
          <h2 className="font-extrabold tracking-tight text-slate-900 text-3xl sm:text-4xl md:text-5xl leading-tight mb-4">
            {isAr ? 'الأسئلة الشائعة.' : 'Questions fréquentes.'}
          </h2>
          <p className="text-slate-600 text-base sm:text-lg leading-relaxed">
            {isAr
              ? 'كل ما تود معرفته عن منصة ريفورا، الخدمات المرافقة والتثبيت في الجزائر.'
              : 'Tout ce que vous devez savoir sur la plateforme, les services et le déploiement.'}
          </p>
        </div>

        {/* Accordion of Filled Tiles (No hairlines) */}
        <div className="flex flex-col gap-3" data-reveal>
          {items.map((item, idx) => (
            <details key={idx} className="group bg-slate-50 rounded-2xl p-6">
              <summary className="flex items-center justify-between cursor-pointer list-none text-lg font-bold text-slate-900">
                <span>{item.question}</span>
                <span className="text-slate-400 group-open:rotate-180 transition-transform duration-200 shrink-0 ms-4">
                  <svg
                    aria-hidden="true"
                    className="w-5 h-5"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                  </svg>
                </span>
              </summary>
              <div className="mt-4 pt-2 text-slate-600 text-base leading-relaxed">
                <p>{item.answer}</p>
              </div>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
