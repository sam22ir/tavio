// The 69 wilayas, code and French name. Codes match the '01' to '69' values stored on companies, contacts, leads and warehouses.
// Law 26-06 of 4 April 2026 created wilayas 59 to 69 (names and numbers fixed by the presidential decree in JO n° 40, June 2026).
// Companies and records in the mother wilayas keep their code: the mother wilayas keep their powers until the new executives are
// installed (transfer by 31 December 2026), so nothing is re-assigned automatically.
export interface Wilaya { code: string; name: string }

export const WILAYAS: readonly Wilaya[] = [
  { code: '01', name: 'Adrar' }, { code: '02', name: 'Chlef' }, { code: '03', name: 'Laghouat' },
  { code: '04', name: 'Oum El Bouaghi' }, { code: '05', name: 'Batna' }, { code: '06', name: 'Béjaïa' },
  { code: '07', name: 'Biskra' }, { code: '08', name: 'Béchar' }, { code: '09', name: 'Blida' },
  { code: '10', name: 'Bouira' }, { code: '11', name: 'Tamanrasset' }, { code: '12', name: 'Tébessa' },
  { code: '13', name: 'Tlemcen' }, { code: '14', name: 'Tiaret' }, { code: '15', name: 'Tizi Ouzou' },
  { code: '16', name: 'Alger' }, { code: '17', name: 'Djelfa' }, { code: '18', name: 'Jijel' },
  { code: '19', name: 'Sétif' }, { code: '20', name: 'Saïda' }, { code: '21', name: 'Skikda' },
  { code: '22', name: 'Sidi Bel Abbès' }, { code: '23', name: 'Annaba' }, { code: '24', name: 'Guelma' },
  { code: '25', name: 'Constantine' }, { code: '26', name: 'Médéa' }, { code: '27', name: 'Mostaganem' },
  { code: '28', name: "M'Sila" }, { code: '29', name: 'Mascara' }, { code: '30', name: 'Ouargla' },
  { code: '31', name: 'Oran' }, { code: '32', name: 'El Bayadh' }, { code: '33', name: 'Illizi' },
  { code: '34', name: 'Bordj Bou Arréridj' }, { code: '35', name: 'Boumerdès' }, { code: '36', name: 'El Tarf' },
  { code: '37', name: 'Tindouf' }, { code: '38', name: 'Tissemsilt' }, { code: '39', name: 'El Oued' },
  { code: '40', name: 'Khenchela' }, { code: '41', name: 'Souk Ahras' }, { code: '42', name: 'Tipaza' },
  { code: '43', name: 'Mila' }, { code: '44', name: 'Aïn Defla' }, { code: '45', name: 'Naâma' },
  { code: '46', name: 'Aïn Témouchent' }, { code: '47', name: 'Ghardaïa' }, { code: '48', name: 'Relizane' },
  { code: '49', name: 'Timimoun' }, { code: '50', name: 'Bordj Badji Mokhtar' }, { code: '51', name: 'Ouled Djellal' },
  { code: '52', name: 'Béni Abbès' }, { code: '53', name: 'In Salah' }, { code: '54', name: 'In Guezzam' },
  { code: '55', name: 'Touggourt' }, { code: '56', name: 'Djanet' }, { code: '57', name: "El M'Ghair" },
  { code: '58', name: 'El Meniaa' },
  { code: '59', name: 'Aflou' }, { code: '60', name: 'Barika' }, { code: '61', name: 'El Kantara' },
  { code: '62', name: 'Bir El Ater' }, { code: '63', name: 'El Aricha' }, { code: '64', name: 'Ksar Chellala' },
  { code: '65', name: 'Aïn Oussara' }, { code: '66', name: 'Messaad' }, { code: '67', name: 'Ksar El Boukhari' },
  { code: '68', name: 'Bou Saâda' }, { code: '69', name: 'El Abiodh Sidi Cheikh' },
];

/** Matches exactly the codes in WILAYAS. The one place the valid range is defined; validators import this. */
export const WILAYA_CODE_RE = new RegExp(`^(${WILAYAS.map((w) => w.code).join('|')})$`);

/** The same set as an HTML `pattern` attribute (the browser anchors it). */
export const WILAYA_CODE_PATTERN = WILAYAS.map((w) => w.code).join('|');

export function isWilayaCode(value: string): boolean {
  return WILAYAS.some((w) => w.code === value);
}

/** Arabic names, by code. */
export const WILAYAS_AR: Record<string, string> = {
  '01': 'أدرار', '02': 'الشلف', '03': 'الأغواط', '04': 'أم البواقي', '05': 'باتنة', '06': 'بجاية', '07': 'بسكرة',
  '08': 'بشار', '09': 'البليدة', '10': 'البويرة', '11': 'تمنراست', '12': 'تبسة', '13': 'تلمسان', '14': 'تيارت',
  '15': 'تيزي وزو', '16': 'الجزائر', '17': 'الجلفة', '18': 'جيجل', '19': 'سطيف', '20': 'سعيدة', '21': 'سكيكدة',
  '22': 'سيدي بلعباس', '23': 'عنابة', '24': 'قالمة', '25': 'قسنطينة', '26': 'المدية', '27': 'مستغانم',
  '28': 'المسيلة', '29': 'معسكر', '30': 'ورقلة', '31': 'وهران', '32': 'البيض', '33': 'إليزي', '34': 'برج بوعريريج',
  '35': 'بومرداس', '36': 'الطارف', '37': 'تندوف', '38': 'تيسمسيلت', '39': 'الوادي', '40': 'خنشلة', '41': 'سوق أهراس',
  '42': 'تيبازة', '43': 'ميلة', '44': 'عين الدفلى', '45': 'النعامة', '46': 'عين تموشنت', '47': 'غرداية',
  '48': 'غليزان', '49': 'تيميمون', '50': 'برج باجي مختار', '51': 'أولاد جلال', '52': 'بني عباس', '53': 'عين صالح',
  '54': 'عين قزام', '55': 'تقرت', '56': 'جانت', '57': 'المغير', '58': 'المنيعة', '59': 'أفلو', '60': 'بريكة',
  '61': 'القنطرة', '62': 'بئر العاتر', '63': 'العريشة', '64': 'قصر الشلالة', '65': 'عين وسارة', '66': 'مسعد',
  '67': 'قصر البخاري', '68': 'بوسعادة', '69': 'الأبيض سيدي الشيخ',
};

/** Other spellings seen in spreadsheets, by code. */
const WILAYA_EXTRA: Record<string, readonly string[]> = {
  '06': ['Bejaia', 'Bougie', 'بجاية'],
  '16': ['Algiers', 'Alger Centre', 'Alger Ville', 'El Djazair', 'Djazair', 'الجزائر العاصمة', 'العاصمة'],
  '25': ['Qacentina', 'Constantine Ville'],
  '31': ['Wahran'],
  '34': ['BBA', 'Bordj Bou Arreridj', 'برج بوعريريج'],
  '22': ['SBA'],
  '15': ['Tizi-Ouzou', 'تيزي وزو'],
  '04': ['Oum El Bouaghi', 'Oum Bouaghi'],
};

/** Letters only, accents and Arabic letter variants merged: أ إ آ→ا, ة→ه, ى→ي, diacritics and tatweel removed. */
const foldWilaya = (v: string) =>
  v
    .normalize('NFKC')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, ' ')
    .trim();

/** Folds, then drops a leading "wilaya"/"ولاية" (with French "de"/"d'") and the Arabic article, so "ولاية الجزائر" meets "جزائر". */
const wilayaKey = (v: string) =>
  foldWilaya(v)
    .replace(/^(wilaya|willaya|ولايه|ولاية)\s+(de\s+|d\s+)?/, '')
    .replace(/^ال(?=[\u0600-\u06ff]{2})/, '')
    .replace(/(^|\s)ال(?=[\u0600-\u06ff]{2})/g, '$1');

const WILAYA_BY_KEY: ReadonlyMap<string, string> = (() => {
  const map = new Map<string, string>();
  for (const w of WILAYAS) {
    for (const name of [w.name, WILAYAS_AR[w.code] ?? '', ...(WILAYA_EXTRA[w.code] ?? [])]) {
      const key = wilayaKey(name);
      if (key && !map.has(key)) map.set(key, w.code);
    }
  }
  return map;
})();

/**
 * Resolves free text to a wilaya code, or undefined: a code ("16", "5" for 05, Arabic digits), a French or Arabic
 * name ("Alger", "béjaia", "الجزائر", "ولاية وهران"), or a code followed by a name ("16 - Alger", "16 الجزائر").
 */
export function resolveWilayaCode(text: string | undefined): string | undefined {
  if (!text) return undefined;
  const t = text
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .trim();
  if (isWilayaCode(t)) return t;
  const lead = /^(\d{1,2})(?:\s*[-–—.:)]?\s*(.*))?$/.exec(t);
  if (lead) {
    const code = lead[1]!.padStart(2, '0');
    if (isWilayaCode(code)) return code;
  }
  return WILAYA_BY_KEY.get(wilayaKey(t));
}
