'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import { screenSrc } from '../DeviceFrame';

interface VercelPillarsTabsProps {
  locale: string;
}

export function VercelPillarsTabs({ locale }: VercelPillarsTabsProps) {
  const [activeTab, setActiveTab] = useState(0);
  const isAr = locale === 'ar';

  const pillars = [
    {
      id: 'acquisition',
      tabLabel: isAr ? 'الزبائن والمحادثات' : 'Acquisition & CRM',
      title: isAr ? 'استقطاب الزبائن وإدارة المحادثات' : 'Centralisation de chaque prospect et opportunité',
      desc: isAr
        ? 'ربط مباشر لجميع مصادر الزبائن: واتساب، فيسبوك، الموقع والمتجر في لوحة كانبان موحدة مع توزيع آلي للمكلفين.'
        : 'Centralisation omnicanale (WhatsApp, site web, téléphone, showroom). Attribution automatique des leads par wilaya et rappels programmés.',
      screen: 'crm-kanban',
      screenAlt: 'CRM et pipeline visuel',
      bullets: [
        isAr ? 'لوحة كانبان تفاعلية تتبع كل مرحلة بيع' : 'Pipeline Kanban visuel avec étapes personnalisées',
        isAr ? 'ربط رسمي ومباشر لتطبيق واتساب للأعمال' : 'Intégration WhatsApp professionnelle pour vos commerciaux',
        isAr ? 'أرشيف كامل للمحادثات والعروض المالية لكل زبون' : 'Historique complet des échanges et des devis par client',
      ],
      modules: ['CRM', 'WhatsApp', 'Messagerie', 'Site & Boutique'],
    },
    {
      id: 'ventes',
      tabLabel: isAr ? 'البيع بالتقسيط والمرابحة' : 'Ventes & Crédit',
      title: isAr ? 'إدارة أقساط المرابحة وتتبع أوراق الدفع' : 'Vente à crédit Mourabaha et traites sécurisées',
      desc: isAr
        ? 'محرك أقساط جزائري مخصص: جداول سداد آلية، استخراج وصولات CCP، ومتابعة دقيقة لكل قسط مع تنبيهات مسبقة.'
        : 'Génération instantanée des échéanciers, conformité des contrats, alertes de paiement par SMS/WhatsApp et suivi rigoureux des traites CCP.',
      screen: 'contract-detail',
      screenAlt: 'Contrat de vente à crédit',
      bullets: [
        isAr ? 'حساب آلي للأقساط مع مراعاة الدفعة الأولى ومدة التمويل' : 'Calcul automatique des mensualités selon l’apport et la durée',
        isAr ? 'توليد عقود قانونية جاهزة للطباعة مع بيانات الكفيل' : 'Édition de contrats conformes prêts pour signature et caution',
        isAr ? 'تنبيهات تلقائية للزبائن قبل تاريخ استحقاق القسط' : 'Rappels WhatsApp automatisés avant chaque date d’échéance',
      ],
      modules: ['Crédit & Mourabaha', 'Facturation', 'Point de vente (POS)', 'Contrats'],
    },
    {
      id: 'operations',
      tabLabel: isAr ? 'المخازن والـ 58 ولاية' : 'Opérations & Stock',
      title: isAr ? 'مزامنة المخازن والطرود عبر 58 ولاية' : 'Stocks multi-dépôts et expéditions 58 wilayas',
      desc: isAr
        ? 'تتبع دقيق لحركة السلع بالأرقام التسلسلية، إشعارات انخفاض المخزون، وربط مباشر مع شبكات التوصيل المحلية.'
        : 'Visibilité en direct sur vos dépôts régionaux, transferts inter-dépôts, numéros de série (IMEI/châssis) et suivi des colis Yalidine/ZR Express.',
      screen: 'pos',
      screenAlt: 'Point de vente et stocks',
      bullets: [
        isAr ? 'ربط فوري بين نقطة البيع في المحل والمخزن الرئيسي' : 'Synchronisation directe entre caisses magasin et dépôt central',
        isAr ? 'تتبع المخزون بالباركود ورقم السلسلة التسلسلي' : 'Gestion fine au numéro de série et traçabilité des lots',
        isAr ? 'إشعارات آلية فور اقتراب أي منتج من حد الطلب' : 'Alertes de réapprovisionnement pour éviter toute rupture',
      ],
      modules: ['Stocks & Dépôts', 'Achats', 'Livraison & Colis', 'Inventaire'],
    },
    {
      id: 'finances',
      tabLabel: isAr ? 'المحاسبة والطابع الجبائي' : 'Finances & SCF',
      title: isAr ? 'فوترة قانونية ومحاسبة وفق النظام المالي الجزائري' : 'Facturation certifiée et plan comptable SCF',
      desc: isAr
        ? 'حساب فوري للطابع الجبائي (1% سقف 10 000 دج)، نسب الرسم على القيمة المضافة 19% و9%، وإدخال آلي في قيود اليومية.'
        : 'Calcul automatique du droit de timbre fiscal selon le mode de paiement, gestion TVA 19%/9%, mentions légales DGI et double écriture SCF.',
      screen: 'invoice',
      screenAlt: 'Facture légale SCF',
      bullets: [
        isAr ? 'تطبيق آلي لقواعد الطابع الجبائي على الدفع نقدا أو بالصك' : 'Calcul réglementaire du droit de timbre sur règlements espèces',
        isAr ? 'إدراج إلزامي لمعرف NIF، السجل التجاري RC ورقم المادة' : 'Mentions obligatoires NIF, RC, NIS et Article d’imposition',
        isAr ? 'ترحيل مباشر إلى الحسابات الفرعية للشجرة المحاسبية 411/512' : 'Ventilation instantanée vers le grand livre et balance générale',
      ],
      modules: ['Facturation légale', 'Comptabilité SCF', 'Banques & CCP', 'Trésorerie'],
    },
    {
      id: 'pilotage',
      tabLabel: isAr ? 'القيادة والذكاء' : 'Pilotage & Données',
      title: isAr ? 'لوحة قيادة تنفيذية ومساعد ذكاء اصطناعي' : 'Visibilité exécutive en direct et assistant IA',
      desc: isAr
        ? 'أرقام حقيقية ومحدثة لحظيا لمدير المؤسسة: المبيعات، السيولة، هوامش الربح والديون في مكان واحد.'
        : 'Indicateurs temps réel pour le dirigeant : chiffre d’affaires encaissé, créances clients, alertes de stock et rapports consolidés.',
      screen: 'overdue',
      screenAlt: 'Pilotage et recouvrement',
      bullets: [
        isAr ? 'مؤشرات أداء مالية وتجارية مباشرة دون انتظار نهاية الشهر' : 'Tableaux de bord consolidés sans attendre la clôture mensuelle',
        isAr ? 'مساعد ذكاء اصطناعي لتلخيص المحادثات واستخراج بيانات الفواتير' : 'Assistant IA pour synthétiser les échanges et transcrire les documents',
        isAr ? 'تخصيص كامل للصلاحيات وأمان مشدد لحماية بيانات شركتكم' : 'Gestion fine des rôles et traçabilité de chaque action utilisateur',
      ],
      modules: ['Tableaux de bord', 'Assistant IA', 'Automatisation', 'API'],
    },
  ];

  const current = (pillars[activeTab] ?? pillars[0])!;

  return (
    <section className="py-20 md:py-28 bg-slate-50" id="modules">
      <div className="s-wrap">
        <div className="text-center max-w-3xl mx-auto mb-12" data-reveal>
          <h2 className="font-extrabold tracking-tight text-slate-900 text-3xl sm:text-4xl md:text-5xl leading-tight mb-4">
            {isAr ? 'خمس ركائز في منظومة موحدة.' : 'Cinq piliers, une seule source de vérité.'}
          </h2>
          <p className="text-slate-600 text-base sm:text-lg leading-relaxed">
            {isAr
              ? 'كل ركيزة تغطي مرحلة حيوية في نمو شركتكم، تشترك في نفس الزبائن، المنتجات، الفواتير والأرقام.'
              : 'Chaque pilier fluidifie une étape clé de votre activité, sans silos et sans réimportations manuelles.'}
          </p>
        </div>

        {/* Tab Navigation Pill Strip */}
        <div className="flex flex-wrap items-center justify-center gap-2 mb-10" data-reveal>
          {pillars.map((p, idx) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setActiveTab(idx)}
              className={`px-4 py-2.5 rounded-xl font-medium text-sm transition-colors ${
                activeTab === idx
                  ? 'bg-[#08409D] text-white'
                  : 'bg-white text-slate-700 hover:bg-slate-200'
              }`}
            >
              {p.tabLabel}
            </button>
          ))}
        </div>

        {/* Tab Content Display */}
        <div className="bg-white rounded-2xl p-8 md:p-12" data-reveal>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            {/* Left Content Column */}
            <div className="lg:col-span-5 flex flex-col gap-6">
              <div>
                <h3 className="font-bold text-slate-900 text-2xl sm:text-3xl tracking-tight leading-tight mb-3">
                  {current.title}
                </h3>
                <p className="text-slate-600 text-base leading-relaxed">
                  {current.desc}
                </p>
              </div>

              {/* Bullet Points with clean inline SVG check */}
              <ul className="flex flex-col gap-3 my-2">
                {current.bullets.map((b, i) => (
                  <li key={i} className="flex items-start gap-3 text-slate-700 text-sm sm:text-base">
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
                    <span>{b}</span>
                  </li>
                ))}
              </ul>

              {/* Module Badges */}
              <div className="pt-4 flex flex-wrap gap-2 items-center">
                <span className="text-sm font-medium text-slate-600">
                  {isAr ? 'التطبيقات المشمولة :' : 'Modules inclus :'}
                </span>
                {current.modules.map((m, i) => (
                  <span
                    key={i}
                    className="px-2.5 py-1 rounded-md text-sm font-medium bg-slate-100 text-slate-700"
                  >
                    {m}
                  </span>
                ))}
              </div>
            </div>

            {/* Right Screen Column (Framed Window marked with data-ui) */}
            <div className="lg:col-span-7" data-ui="true">
              <div className="rounded-xl overflow-hidden bg-slate-100">
                <div className="h-8 bg-slate-200/70 flex items-center px-4 gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
                  <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
                  <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
                  <span className="text-xs font-medium text-slate-600 mx-auto">
                    revora.dz · {current.tabLabel}
                  </span>
                </div>
                <div className="relative aspect-[16/10] overflow-hidden">
                  <Image
                    src={screenSrc(current.screen, locale)}
                    alt={current.screenAlt}
                    fill
                    className="object-cover object-top"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
