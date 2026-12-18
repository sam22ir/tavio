'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { localeHref } from '../../content/nav';

interface VercelDiagnosticProps {
  locale: string;
}

export function VercelDiagnostic({ locale }: VercelDiagnosticProps) {
  const isAr = locale === 'ar';

  const [sector, setSector] = useState<'credit' | 'wholesale' | 'pos' | 'services'>('credit');
  const [revenue, setRevenue] = useState(20); // in millions DZD / month
  const [teamSize, setTeamSize] = useState(12);
  const [bottleneck, setBottleneck] = useState<'impayes' | 'whatsapp' | 'caisse' | 'stock'>('impayes');

  // Leakage formula
  const sectorMultiplier = {
    credit: 0.052,
    wholesale: 0.038,
    pos: 0.045,
    services: 0.032,
  }[sector];

  const bottleneckMultiplier = {
    impayes: 1.0,
    whatsapp: 0.75,
    caisse: 0.65,
    stock: 0.85,
  }[bottleneck];

  const estimatedLossDzd = Math.round(
    revenue * 1000000 * sectorMultiplier * bottleneckMultiplier * (1 + (teamSize - 5) * 0.02)
  );

  const formattedDzd = new Intl.NumberFormat(isAr ? 'ar-DZ' : 'fr-DZ').format(estimatedLossDzd);

  const findings = {
    impayes: {
      title: isAr ? 'أقساط متأخرة وشيكات بدون متابعة' : 'Retards d’échéances et traites impayées',
      cause: isAr
        ? 'غياب التنبيهات المسبقة ومتابعة الاقتطاعات يرفع مهلة التحصيل بمعدل 28 يوماً لكل ملف.'
        : 'Absence d’échéancier dynamique et d’alertes WhatsApp préventives : +28 jours de délai moyen de recouvrement.',
      module: isAr ? 'وحدة البيع بالتقسيط والمرابحة' : 'Module Ventes à crédit & CCP',
    },
    whatsapp: {
      title: isAr ? 'طلبات زبائن تضيع في المحادثات' : 'Leads WhatsApp et appels sans relance',
      cause: isAr
        ? 'عدم وجود نظام CRM يوزع المحادثات آليا على البائعين يؤدي إلى فقدان 35% من المشترين المهتمين.'
        : 'Prospects non centralisés : 35% des demandes WhatsApp restent sans devis ni relance commerciale.',
      module: isAr ? 'وحدة إدارة الزبائن ومسار المبيعات' : 'Module CRM & Messagerie',
    },
    caisse: {
      title: isAr ? 'فوارق يومية في الصناديق والمحلات' : 'Écarts de caisse et erreurs fiscales',
      cause: isAr
        ? 'فواتير يدوية وحساب خاطئ للطابع الجبائي 1% يعرض الشركة لغرامات جبائية وفوارق نقدية.'
        : 'Calculs manuels du timbre fiscal et TVA : risque fiscal DGI et écarts entre caisse physique et comptes.',
      module: isAr ? 'وحدة الفوترة القانونية والمحاسبة SCF' : 'Module Facturation légale & SCF',
    },
    stock: {
      title: isAr ? 'فروقات المخزون بين الولايات ونفاد السلع' : 'Ruptures de stock et écarts multi-dépôts',
      cause: isAr
        ? 'تسيير المخازن بملفات Excel منفصلة يسبب نفاد السلع الأكثر طلباً بينما تتكدس في مستودع آخر.'
        : 'Désynchronisation entre magasins et dépôt central : ruptures sur les best-sellers et immobilisation de cash.',
      module: isAr ? 'وحدة المخازن والتوزيع 58 ولاية' : 'Module Stocks & 58 Wilayas',
    },
  };

  const currentFinding = findings[bottleneck];

  return (
    <section className="py-20 md:py-28 bg-white" id="diagnostic">
      <div className="s-wrap">
        <div className="text-center max-w-3xl mx-auto mb-16" data-reveal>
          <h2 className="font-extrabold tracking-tight text-slate-900 text-3xl sm:text-4xl md:text-5xl leading-tight mb-4">
            {isAr ? 'احسب أين يتسرب نمو مؤسستكم.' : 'Estimez votre fuite de croissance.'}
          </h2>
          <p className="text-slate-600 text-base sm:text-lg leading-relaxed">
            {isAr
              ? 'اختر معطيات شركتكم لتقدير حجم الهدر المالي الشهري ومعرفة الحل المناسب من منصة ريفورا.'
              : 'Configurez les paramètres de votre activité pour évaluer la friction financière et découvrir le module qui l’élimine.'}
          </p>
        </div>

        {/* Interactive Calculator Card */}
        <div className="max-w-4xl mx-auto rounded-2xl bg-slate-50 overflow-hidden" data-reveal>
          <div className="grid grid-cols-1 md:grid-cols-12">
            {/* Left Result Column (5 cols) */}
            <div className="md:col-span-5 bg-[#0A1633] text-white p-8 md:p-10 flex flex-col justify-between">
              <div>
                <div className="mb-8">
                  <div className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-amber-400 tracking-tight leading-none mb-2 nums">
                    {formattedDzd} DZD
                  </div>
                  <div className="text-sm text-slate-300 font-medium">
                    {isAr ? 'مستحقات وهوامش متسربة شهرياً' : 'Marge récupérable estimée / mois'}
                  </div>
                </div>

                <div className="pt-4">
                  <h4 className="font-bold text-white text-base leading-snug mb-2">
                    {isAr ? 'التشخيص : ' : 'Constat : '}{currentFinding.title}
                  </h4>
                  <p className="text-sm text-slate-300 leading-relaxed mb-4">
                    {currentFinding.cause}
                  </p>
                  <div className="bg-white/10 rounded-lg p-3 text-sm text-slate-200">
                    <span className="text-slate-400 block mb-0.5">{isAr ? 'الحل في ريفورا :' : 'Module recommandé :'}</span>
                    <strong className="text-white font-semibold">{currentFinding.module}</strong>
                  </div>
                </div>
              </div>

              <div className="pt-8">
                <Link
                  href={localeHref(locale, '/contact?type=audit')}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl font-semibold text-sm text-[#0A1633] bg-white hover:bg-slate-100 transition-colors"
                >
                  <span>{isAr ? 'طلب تدقيق مجاني لمؤسستكم' : 'Demander l’audit complet'}</span>
                  <span aria-hidden="true">{isAr ? '←' : '→'}</span>
                </Link>
              </div>
            </div>

            {/* Right Controls Column (7 cols) */}
            <div className="md:col-span-7 p-8 md:p-10 flex flex-col gap-6 bg-white">
              {/* Sector */}
              <div>
                <label className="text-sm font-semibold text-slate-800 block mb-2.5">
                  {isAr ? 'قطاع النشاط' : 'Secteur d’activité'}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'credit', label: isAr ? 'أجهزة كهرومنزلية / تقسيط' : 'Électroménager / Crédit' },
                    { id: 'wholesale', label: isAr ? 'توزيع وتجارة الجملة' : 'Distribution & Grossiste' },
                    { id: 'pos', label: isAr ? 'محلات تجزئة ونقاط بيع' : 'Commerce de détail & POS' },
                    { id: 'services', label: isAr ? 'خدمات وشركات B2B' : 'Services & B2B' },
                  ].map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSector(s.id as any)}
                      className={`px-3 py-2.5 rounded-lg text-sm font-medium text-start transition-colors ${
                        sector === s.id
                          ? 'bg-[#08409D] text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Monthly Revenue Slider */}
              <div>
                <div className="flex justify-between items-center mb-2">
                  <label className="text-sm font-semibold text-slate-800">
                    {isAr ? 'رقم الأعمال الشهري' : 'Chiffre d’affaires mensuel'}
                  </label>
                  <span className="text-sm font-bold text-[#08409D] nums">
                    {revenue} M DZD / {isAr ? 'شهر' : 'mois'}
                  </span>
                </div>
                <input
                  type="range"
                  min="2"
                  max="100"
                  step="2"
                  value={revenue}
                  onChange={(e) => setRevenue(Number(e.target.value))}
                  className="w-full accent-[#08409D] cursor-pointer"
                />
              </div>

              {/* Team Size Slider */}
              <div>
                <div className="flex justify-between items-center mb-2">
                  <label className="text-sm font-semibold text-slate-800">
                    {isAr ? 'حجم فريق العمل' : 'Taille de l’équipe'}
                  </label>
                  <span className="text-sm font-bold text-[#08409D] nums">
                    {teamSize} {isAr ? 'مستخدم' : 'utilisateurs'}
                  </span>
                </div>
                <input
                  type="range"
                  min="2"
                  max="60"
                  step="1"
                  value={teamSize}
                  onChange={(e) => setTeamSize(Number(e.target.value))}
                  className="w-full accent-[#08409D] cursor-pointer"
                />
              </div>

              {/* Bottleneck Selector */}
              <div>
                <label className="text-sm font-semibold text-slate-800 block mb-2.5">
                  {isAr ? 'نقطة الاختناق الأكثر إلحاحاً' : 'Goulot d’étranglement prioritaire'}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'impayes', label: isAr ? 'أقساط متأخرة / CCP' : 'Impayés crédit / CCP' },
                    { id: 'whatsapp', label: isAr ? 'زبائن واتساب ضائعون' : 'Leads WhatsApp perdus' },
                    { id: 'caisse', label: isAr ? 'فوارق الصندوق والموزعين' : 'Écarts caisse & livreurs' },
                    { id: 'stock', label: isAr ? 'فروقات المخزون بين الولايات' : 'Friction stock multi-wilayas' },
                  ].map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setBottleneck(b.id as any)}
                      className={`px-3 py-2 rounded-lg text-sm font-medium text-start transition-colors ${
                        bottleneck === b.id
                          ? 'bg-[#08409D] text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
