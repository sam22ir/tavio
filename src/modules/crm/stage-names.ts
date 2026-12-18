import { LEAD_STAGES, LEGACY_DEFAULT_STAGE_NAMES } from './schema';

type Locale = 'fr' | 'ar' | 'en';

const KNOWN_NAMES: readonly Readonly<Record<Locale, string>>[] = [
  ...LEAD_STAGES.map((s) => s.names),
  ...LEGACY_DEFAULT_STAGE_NAMES,
];

/**
 * Stage names are stored in the language the company was created in (the Mourabaha template stores French).
 * The lead steps exist in all three languages, so a stored known name is shown in the viewer's language;
 * custom stage names are returned unchanged.
 */
export function stageLabel(name: string, locale: Locale): string {
  for (const names of KNOWN_NAMES) {
    if ((Object.values(names) as string[]).includes(name)) return names[locale];
  }
  return name;
}
