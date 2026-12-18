import React from 'react';
import Image from 'next/image';

interface VercelBentoGridProps {
  locale: string;
}

export function VercelBentoGrid({ locale }: VercelBentoGridProps) {
  const isAr = locale === 'ar';

  return (
    <section className="py-20 md:py-28 bg-white" id="algerie">
      <div className="s-wrap">
        <div className="text-center max-w-3xl mx-auto mb-16" data-reveal>
          <h2 className="font-extrabold tracking-tight text-slate-900 text-3xl sm:text-4xl md:text-5xl leading-tight mb-4">
            {isAr ? 'صُمم خصيصاً للميدان الجزائري.' : 'Bâti pour l’Algérie, pas traduit à la hâte.'}
          </h2>
          <p className="text-slate-600 text-base sm:text-lg leading-relaxed">
            {isAr
              ? 'ليس مجرد نظام أجنبي مترجم، بل منصة أُنشئت وفق القوانين الجبائية، البنكية والتجارية المعمول بها وطنيا.'
              : 'Chaque module intègre nativement les obligations fiscales, comptables et logistiques algériennes.'}
          </p>
        </div>

        {/* Bento Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6" data-reveal>
          {/* Card 1: Vente à Crédit & Mourabaha (Span 2) */}
          <div className="lg:col-span-2 bg-slate-50 rounded-2xl p-8 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-3 mb-4">
                <span className="px-3 py-1 rounded-lg bg-blue-100 text-[#08409D] font-bold text-sm">
                  DZD
                </span>
                <span className="text-sm font-medium text-slate-600">
                  {isAr ? 'التمويل والمبيعات' : 'Financement & Vente à tempérament'}
                </span>
              </div>
              <h3 className="font-bold text-slate-900 text-2xl tracking-tight mb-3">
                {isAr ? 'البيع بالتقسيط والمرابحة' : 'Vente à crédit et Mourabaha'}
              </h3>
              <p className="text-slate-600 text-base leading-relaxed max-w-xl">
                {isAr
                  ? 'جداول استهلاك للأقساط، تتبع دوري لملفات الزبائن والكفلاء، ودعم كامل لاقتطاعات بريد الجزائر ودفعات BaridiMob مع تنبيهات استحقاق.'
                  : 'Génération instantanée des échéanciers, vérification des cautions, prélèvements automatiques CCP, BaridiMob et suivi des traites.'}
              </p>
            </div>

            <div className="mt-8 flex flex-wrap gap-4 items-center text-sm font-medium text-slate-700">
              <span className="inline-flex items-center gap-1.5 text-emerald-700">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                {isAr ? 'عقود جاهزة للطباعة' : 'Contrats certifiés'}
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#08409D]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#08409D]" />
                {isAr ? 'تنبيهات تلقائية للزبائن' : 'Rappels WhatsApp automatiques'}
              </span>
              <span className="inline-flex items-center gap-1.5 text-slate-700">
                <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                {isAr ? 'جداول استهلاك الأقساط' : 'Tableaux d’amortissement'}
              </span>
            </div>
          </div>

          {/* Card 2: Timbre Fiscal & TVA Algérie */}
          <div className="bg-slate-50 rounded-2xl p-8 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-3 mb-4">
                <span className="px-3 py-1 rounded-lg bg-amber-100 text-amber-800 font-bold text-sm">
                  1%
                </span>
                <span className="text-sm font-medium text-slate-600">
                  {isAr ? 'الضرائب والجباية' : 'Fiscalité Algérienne'}
                </span>
              </div>
              <h3 className="font-bold text-slate-900 text-xl tracking-tight mb-3">
                {isAr ? 'الطابع الجبائي والرسم 19%' : 'Timbre fiscal & TVA 19% / 9%'}
              </h3>
              <p className="text-slate-600 text-base leading-relaxed">
                {isAr
                  ? 'حساب آلي دقيق لرسم الطابع الجبائي عند الدفع نقداً وفق السقف القانوني، مع إدراج إلزامي للـ NIF وNIS وRC ورقم المادة.'
                  : 'Calcul automatique du droit de timbre fiscal sur encaissements espèces (1% plafonné) et mentions obligatoires NIF, RC, NIS, Article.'}
              </p>
            </div>
            <div className="mt-6 text-sm font-medium text-slate-600">
              {isAr ? 'فوترة مطابقة للمديرية العامة للضرائب' : 'Conforme DGI Algérie'}
            </div>
          </div>

          {/* Card 3: Comptabilité SCF Algérie */}
          <div className="bg-slate-50 rounded-2xl p-8 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-3 mb-4">
                <span className="px-3 py-1 rounded-lg bg-emerald-100 text-emerald-800 font-bold text-sm">
                  SCF
                </span>
                <span className="text-sm font-medium text-slate-600">
                  {isAr ? 'المحاسبة القانونية' : 'Système Comptable Financier'}
                </span>
              </div>
              <h3 className="font-bold text-slate-900 text-xl tracking-tight mb-3">
                {isAr ? 'محاسبة مالية SCF كاملة' : 'Comptabilité SCF Algérie'}
              </h3>
              <p className="text-slate-600 text-base leading-relaxed">
                {isAr
                  ? 'مدونة الحسابات الرسمية، قيود مزدوجة آلية لكل فاتورة وسند دفع، ميزان مراجعة وجدول حسابات النتائج TCR بضغطة زر.'
                  : 'Plan comptable officiel SCF, double écriture automatique pour chaque vente, TCR et bilan d’exercice sans ressaisie comptable.'}
              </p>
            </div>
            <div className="mt-6 text-sm font-medium text-slate-600">
              {isAr ? 'جاهزة للمحافظ المحاسبي ومفتشية الضرائب' : 'Prêt pour l’expert-comptable'}
            </div>
          </div>

          {/* Card 4: Multi-Dépôts 58 Wilayas */}
          <div className="bg-slate-50 rounded-2xl p-8 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-3 mb-4">
                <span className="px-3 py-1 rounded-lg bg-blue-100 text-[#08409D] font-bold text-sm">
                  58
                </span>
                <span className="text-sm font-medium text-slate-600">
                  {isAr ? 'المخازن واللوجستيك' : 'Logistique Nationale'}
                </span>
              </div>
              <h3 className="font-bold text-slate-900 text-xl tracking-tight mb-3">
                {isAr ? 'مستودعات وتوزيع 58 ولاية' : 'Multi-dépôts & 58 Wilayas'}
              </h3>
              <p className="text-slate-600 text-base leading-relaxed">
                {isAr
                  ? 'رؤية لحظية لمخزون كل فرع ومستودع عبر القطر الوطني، تحويلات فورية وتتبع وصول السلع مع السائقين.'
                  : 'Gestion en temps réel des stocks par agence et wilaya, bons de transfert inter-magasins et traçabilité livreurs.'}
              </p>
            </div>
            <div className="mt-6 text-sm font-medium text-slate-600">
              {isAr ? 'تحويلات فورية دون ضياع للسلع' : 'Traçabilité totale des flux'}
            </div>
          </div>

          {/* Card 5: Souveraineté & Loi 18-07 (Span 2) with real Algerian infrastructure photograph */}
          <div className="lg:col-span-2 bg-slate-50 rounded-2xl p-8 flex flex-col justify-between">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
              <div className="md:col-span-8">
                <div className="flex items-center gap-3 mb-4">
                  <span className="px-3 py-1 rounded-lg bg-slate-200 text-slate-800 font-bold text-sm">
                    LOCAL
                  </span>
                  <span className="text-sm font-medium text-slate-600">
                    {isAr ? 'السيادة الرقمية' : 'Souveraineté des données'}
                  </span>
                </div>
                <h3 className="font-bold text-slate-900 text-2xl tracking-tight mb-3">
                  {isAr ? 'السيادة الرقمية والقانون 18-07' : 'Souveraineté et Loi 18-07'}
                </h3>
                <p className="text-slate-600 text-base leading-relaxed max-w-xl">
                  {isAr
                    ? 'امتثال كامل للقانون الجزائري 18-07 لحماية المعطيات ذات الطابع الشخصي. يمكنكم تشغيل ريفورا على خوادمكم الخاصة عبر Docker دون أي اعتماد على سحابة خارجية.'
                    : 'Conformité rigoureuse avec la loi 18-07 relative à la protection des données. Vous avez le choix entre Cloud souverain et déploiement On-premise sur vos propres serveurs en conteneur Docker.'}
                </p>
              </div>

              <div className="md:col-span-4 aspect-[4/3] rounded-xl overflow-hidden bg-slate-200">
                <Image
                  src="/images/algiers-montage.png"
                  alt="Alger, siège et infrastructure nationale de Revora"
                  width={600}
                  height={450}
                  className="w-full h-full object-cover"
                />
              </div>
            </div>

            <div className="mt-8 flex flex-wrap gap-4 items-center text-sm font-medium text-slate-700">
              <span className="inline-flex items-center gap-1.5 text-[#08409D]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#08409D]" />
                {isAr ? 'حاوية Docker مستقلة' : 'Déploiement Docker autonome'}
              </span>
              <span className="inline-flex items-center gap-1.5 text-slate-700">
                <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                {isAr ? 'نسخ احتياطي محلي يومي' : 'Sauvegardes automatiques'}
              </span>
              <span className="inline-flex items-center gap-1.5 text-emerald-700">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                {isAr ? 'سرعة فائقة على الشبكة المحلية' : 'Fonctionne sur réseau local LAN'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
