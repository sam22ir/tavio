import React from 'react';

interface VercelContrastProps {
  locale: string;
}

export function VercelContrast({ locale }: VercelContrastProps) {
  const isAr = locale === 'ar';

  const withoutItems = [
    isAr ? 'رسائل وطلبات واتساب تضيع دون تسجيل أو متابعة تجارية' : 'Prospects WhatsApp et appels perdus sans suivi commercial',
    isAr ? 'أقساط بيع بالتقسيط غير مضبوطة وتأخير في تحصيل الشيكات والـ CCP' : 'Ventes à crédit mal encadrées et traites CCP oubliées',
    isAr ? 'فواتير يدوية مع أخطاء متكررة في حساب الطابع الجبائي والضريبة' : 'Factures manuelles avec risques d’erreurs de timbre fiscal et TVA',
    isAr ? 'مخزون مبعثر على ملفات Excel وفوارق مستمرة بين المستودعات' : 'Stock sur Excel désynchronisé et ruptures imprévues en rayon',
    isAr ? 'المدير بدون أرقام دقيقة حتى نهاية الشهر أو موعد المحاسب' : 'Aucune visibilité sur la marge réelle avant la fin du mois',
  ];

  const withItems = [
    isAr ? 'كل زبون مسجل في مسار واضح ومعين لمندوب المبيعات فورا' : 'Chaque prospect tracé dans un pipeline clair et attribué en 1 clic',
    isAr ? 'جدول أقساط آلي، تنبيهات قبل موعد الاستحقاق ومتابعة الاقتطاعات' : 'Échéanciers stricts, prélèvements CCP et alertes de relance',
    isAr ? 'فواتير وسندات تسليم قانونية برقم تسلسلي وحساب آلي للضرائب' : 'Facturation 100% conforme avec calcul automatique du timbre fiscal',
    isAr ? 'تتبع لحظي للسلع عبر كافة الفروع والمستودعات في 58 ولاية' : 'Visibilité instantanée des stocks sur tous vos dépôts en Algérie',
    isAr ? 'لوحة قيادة في يدك تظهر المبيعات، السيولة والديون لحظة بلحظة' : 'Tableau de bord en direct : chiffre d’affaires, trésorerie et marges',
  ];

  return (
    <section className="py-20 md:py-28 bg-slate-100">
      <div className="s-wrap">
        <div className="text-center max-w-3xl mx-auto mb-16" data-reveal>
          <h2 className="font-extrabold tracking-tight text-slate-900 text-3xl sm:text-4xl md:text-5xl leading-tight mb-4">
            {isAr ? 'بدون منظومة، تتسرب المارج.' : 'Sans système unifié, la marge s’échappe.'}
          </h2>
          <p className="text-slate-600 text-base sm:text-lg leading-relaxed">
            {isAr
              ? 'مقارنة مباشرة بين العمل بالأدوات المبعثرة القديمة، والعمل بنظام ريفورا الموحد.'
              : 'La différence entre bricoler avec des outils séparés et piloter son entreprise avec une seule plateforme.'}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 max-w-5xl mx-auto" data-reveal>
          {/* SANS REVORA */}
          <div className="bg-slate-200/60 rounded-2xl p-8 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-6 pb-2">
                <span className="px-3 py-1 rounded-md text-sm font-semibold bg-rose-100 text-rose-800">
                  {isAr ? 'بدون ريفورا' : 'Sans Revora'}
                </span>
                <span className="text-sm font-medium text-rose-800">
                  {isAr ? 'مشتت وبطيء' : 'Friction et dispersion'}
                </span>
              </div>

              <ul className="flex flex-col gap-4">
                {withoutItems.map((item, i) => (
                  <li key={i} className="flex items-start gap-3 text-slate-700 text-sm sm:text-base">
                    <svg
                      aria-hidden="true"
                      className="w-5 h-5 text-rose-600 shrink-0 mt-0.5"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={2.5}
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-8 pt-4 text-sm font-medium text-slate-600">
              {isAr ? 'النتيجة : خسارة الزبائن، نزيف في السيولة وفواتير غير مطابقة' : 'Conséquence : friction permanente et croissance bridée'}
            </div>
          </div>

          {/* AVEC REVORA */}
          <div className="bg-white rounded-2xl p-8 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-6 pb-2">
                <span className="px-3 py-1 rounded-md text-sm font-semibold bg-blue-100 text-[#08409D]">
                  {isAr ? 'مع ريفورا' : 'Avec Revora'}
                </span>
                <span className="text-sm font-medium text-[#08409D]">
                  {isAr ? 'دقيق وموحد' : 'Contrôle et visibilité'}
                </span>
              </div>

              <ul className="flex flex-col gap-4">
                {withItems.map((item, i) => (
                  <li key={i} className="flex items-start gap-3 text-slate-900 text-sm sm:text-base font-medium">
                    <svg
                      aria-hidden="true"
                      className="w-5 h-5 text-[#08409D] shrink-0 mt-0.5"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={2.5}
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                    </svg>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-8 pt-4 text-sm font-semibold text-[#08409D]">
              {isAr ? 'النتيجة : تحكم تام في العمليات، زيادة المبيعات وراحة بال للمدير' : 'Résultat : contrôle absolu, gain de temps et trésorerie sécurisée'}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
