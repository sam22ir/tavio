import React from 'react';

interface MetricsStripProps {
  locale: string;
}

export function MetricsStrip({ locale }: MetricsStripProps) {
  const isAr = locale === 'ar';

  const metrics = [
    { num: '20', label: isAr ? 'تطبيقا في منصة واحدة' : 'Modules unifiés' },
    { num: '100%', label: isAr ? 'مطابقة للمحاسبة المالية SCF' : 'Conforme au SCF Algérie' },
    { num: '58', label: isAr ? 'ولاية مغطاة لوجستيا' : 'Wilayas gérées en direct' },
    { num: '0 DZD', label: isAr ? 'تكلفة التدقيق الأولي' : 'Audit initial offert' },
    { num: 'LOCAL', label: isAr ? 'خيار التثبيت On-Premise' : 'Cloud ou On-Premise (Loi 18-07)' },
  ];

  return (
    <section className="w-full bg-slate-50 py-10">
      <div className="s-wrap">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-6 text-center">
          {metrics.map((item, idx) => (
            <div key={idx} className="flex flex-col items-center gap-1.5" data-reveal>
              <span className="font-bold text-2xl sm:text-3xl tracking-tight text-[#08409D] nums">
                {item.num}
              </span>
              <span className="text-sm font-medium text-slate-600">
                {item.label}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
