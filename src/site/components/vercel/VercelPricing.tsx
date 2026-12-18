'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { localeHref } from '../../content/nav';

interface VercelPricingProps {
  locale: string;
}

export function VercelPricing({ locale }: VercelPricingProps) {
  const isAr = locale === 'ar';
  const [selectedPlan, setSelectedPlan] = useState(1); // Middle plan (Pro) selected on load

  const plans = [
    {
      id: 'starter',
      name: isAr ? 'المجانية للبداية' : 'Starter',
      subtitle: isAr ? 'لاكتشاف المنصة وتسيير أولى المعاملات' : 'Pour structurer vos premiers flux',
      price: '0',
      currency: 'DZD',
      period: isAr ? 'مجانا بدون مدة' : 'Gratuit sans limite',
      summary: isAr
        ? 'الحساب المجاني يتيح لـ 3 مستخدمين تسيير حتى 50 فاتورة شهرياً، مع تتبع الزبائن والمخزن الرئيسي ودعم تقني أونلاين.'
        : 'Idéal pour démarrer : jusqu’à 3 utilisateurs, 50 factures par mois, gestion de vos premiers contacts et 1 dépôt de stock.',
      features: [
        isAr ? 'حتى 3 مستخدمين' : 'Jusqu’à 3 utilisateurs',
        isAr ? 'إدارة أولية للزبائن' : 'CRM & gestion des contacts',
        isAr ? '50 فاتورة شهرياً' : '50 factures par mois',
        isAr ? 'مستودع تخزين واحد' : '1 dépôt de stock',
      ],
      cta: isAr ? 'بدء الاستخدام مجانا' : 'Commencer gratuitement',
      href: '/contact?type=starter',
    },
    {
      id: 'pro',
      name: isAr ? 'الاحترافية للتوسع' : 'Pro',
      subtitle: isAr ? 'الخيار المفضل للمؤسسات والتجار' : 'Le choix de référence des PME en croissance',
      price: '3 500',
      currency: 'DZD',
      period: isAr ? '/ مستخدم / شهر' : '/ utilisateur / mois',
      summary: isAr
        ? 'المنظومة الكاملة للمبيعات: بيع بالتقسيط والمرابحة، اقتطاعات CCP، فوترة قانونية بالطابع الجبائي، نقاط بيع ومستودعات متعددة.'
        : 'La solution complète pour votre croissance : vente à crédit Mourabaha, prélèvements CCP, facturation certifiée avec timbre fiscal et 5 dépôts.',
      features: [
        isAr ? 'حتى 20 مستخدما' : 'Jusqu’à 20 utilisateurs',
        isAr ? 'البيع بالتقسيط، المرابحة وتتبع أقساط CCP' : 'Vente à crédit, traites & prélèvements CCP',
        isAr ? 'فوترة غير محدودة مع الطابع الجبائي' : 'Facturation illimitée avec timbre fiscal',
        isAr ? 'نقاط بيع (POS) وتتبع الباركود' : 'Point de vente (POS) et scan code-barres',
        isAr ? 'مستودعات متعددة (حتى 5 مستودعات)' : 'Multi-dépôts (jusqu’à 5 dépôts)',
      ],
      cta: isAr ? 'طلب تدقيق مجاني' : 'Demander l’audit gratuit',
      href: '/contact?type=pro',
    },
    {
      id: 'entreprise',
      name: isAr ? 'المؤسسات الكبرى' : 'Entreprise',
      subtitle: isAr ? 'للشركات والمصانع ذات المتطلبات الخاصة' : 'Sur-mesure et déploiement On-premise',
      price: '7 000',
      currency: 'DZD',
      period: isAr ? '/ مستخدم / شهر' : '/ utilisateur / mois',
      summary: isAr
        ? 'كافة التطبيقات العشرين مفتوحة دون حدود: محاسبة مالية SCF، خيار التثبيت المحلي On-premise عبر Docker، وتدريب الفرق ميدانيا في مقركم.'
        : 'Toutes les capacités débloquées : comptabilité SCF officielle, déploiement Docker On-premise en Algérie et accompagnement dédié sur site.',
      features: [
        isAr ? 'عدد غير محدود من المستخدمين' : 'Utilisateurs illimités',
        isAr ? 'جميع التطبيقات الـ 20 بالكامل' : 'Tous les 20 modules débloqués',
        isAr ? 'محاسبة مالية SCF كاملة (ميزانية، TCR)' : 'Comptabilité SCF complète (Bilan, TCR)',
        isAr ? 'تثبيت On-premise Docker في الجزائر' : 'Hébergement On-premise Docker en Algérie',
        isAr ? 'مستودعات غير محدودة عبر 58 ولاية' : 'Dépôts illimités sur les 58 wilayas',
      ],
      cta: isAr ? 'التواصل مع مستشارينا' : 'Contacter nos conseillers',
      href: '/contact?type=enterprise',
    },
  ];

  const current = (plans[selectedPlan] ?? plans[0])!;

  return (
    <section className="py-20 md:py-28 bg-slate-50" id="tarifs">
      <div className="s-wrap">
        <div className="text-center max-w-3xl mx-auto mb-16" data-reveal>
          <h2 className="font-extrabold tracking-tight text-slate-900 text-3xl sm:text-4xl md:text-5xl leading-tight mb-4">
            {isAr ? 'أسعار واضحة ومدروسة بالدينار.' : 'Des tarifs simples, en dinars.'}
          </h2>
          <p className="text-slate-600 text-base sm:text-lg leading-relaxed">
            {isAr
              ? 'استثمار محلي مباشر بدون الحاجة للعملة الصعبة أو بطاقات دولية.'
              : 'Facturation locale en DZD sans surprise, adaptée aux PME algériennes.'}
          </p>
        </div>

        {/* Plan names, one live figure: Columns 1-5 hold plan names, Columns 7-12 hold live stage */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center max-w-5xl mx-auto" data-reveal>
          {/* Plan Names List (Columns 1-5) */}
          <div className="lg:col-span-5 flex flex-col gap-4">
            {plans.map((p, idx) => {
              const isSelected = selectedPlan === idx;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedPlan(idx)}
                  className={`text-start p-6 rounded-2xl transition-colors flex items-center justify-between ${
                    isSelected ? 'bg-white' : 'hover:bg-slate-200/50'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`w-2.5 h-2.5 rounded-full shrink-0 transition-colors ${
                        isSelected ? 'bg-[#08409D]' : 'bg-slate-300'
                      }`}
                    />
                    <div>
                      <div
                        className={`text-2xl sm:text-3xl font-bold tracking-tight transition-colors ${
                          isSelected ? 'text-slate-900' : 'text-slate-500'
                        }`}
                      >
                        {p.name}
                      </div>
                      <div className="text-sm font-medium text-slate-500 mt-1">
                        {p.subtitle}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Live Stage (Columns 7-12) */}
          <div className="lg:col-span-7 bg-white rounded-3xl p-8 md:p-12 flex flex-col justify-between">
            <div>
              <div className="flex items-baseline gap-2 mb-4">
                <span className="text-4xl sm:text-6xl font-extrabold text-slate-900 tracking-tight nums">
                  {current.price}
                </span>
                <span className="text-xl sm:text-2xl font-bold text-slate-700">
                  {current.currency}
                </span>
                <span className="text-sm sm:text-base font-medium text-slate-500 ms-2">
                  {current.period}
                </span>
              </div>

              <p className="text-slate-600 text-base sm:text-lg leading-relaxed mb-6">
                {current.summary}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-8">
                {current.features.map((f, i) => (
                  <div key={i} className="flex items-center gap-2 text-sm font-medium text-slate-700">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#08409D]" />
                    <span>{f}</span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <Link
                href={localeHref(locale, current.href)}
                className="inline-flex items-center justify-center gap-2 px-8 py-4 rounded-xl font-semibold text-white bg-[#08409D] hover:bg-[#06337E] active:scale-[0.98] transition-colors text-base"
              >
                <span>{current.cta}</span>
                <span aria-hidden="true">{isAr ? '←' : '→'}</span>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
