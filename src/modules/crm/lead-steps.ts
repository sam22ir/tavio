// Names a stage may carry before the ten lead steps, and where the sync takes it. Pure data, no database access.
import { LEAD_STAGES, type LeadStageKey } from './schema';

/**
 * A rename keeps the stage, its id and its leads, under the French step name. A merge moves the leads to the
 * step and deletes the stage. An exit marks its open leads lost with the reason, moves every lead to the first
 * step and deletes the stage.
 */
export type StageAlias =
  | { name: string; kind: 'rename'; to: LeadStageKey }
  | { name: string; kind: 'merge'; to: LeadStageKey }
  | { name: string; kind: 'exit'; lostReason: string };

const rename = (to: LeadStageKey, ...names: string[]): StageAlias[] => names.map((name) => ({ name, kind: 'rename', to }));
const merge = (to: LeadStageKey, ...names: string[]): StageAlias[] => names.map((name) => ({ name, kind: 'merge', to }));

export const LEAD_STAGE_ALIASES: readonly StageAlias[] = [
  // Steps stored in English or Arabic (companies created in those languages). Stored names are French.
  ...LEAD_STAGES.flatMap((s) => rename(s.key, s.names.en, s.names.ar)),
  // The earlier four-stage default pipeline, in its three languages.
  ...rename('new', 'Nouveau', 'New', 'جديد'),
  ...merge('interested', 'Proposition', 'Proposal', 'عرض'),
  ...rename('delivered', 'Gagné', 'Won', 'مربوح'),
  // The earlier 13-stage Mourabaha template.
  ...rename('new', 'Nouveau Lead'),
  ...rename('file_preparing', "En attente de l'envoi du dossier"),
  ...rename('file_sent', 'Transmis BO'),
  ...merge('new', 'Déjà contacté'),
  ...merge('interested', 'Orienté showroom'),
  ...merge('file_preparing', 'Dossier reçu'),
  { name: 'Pas intéressé', kind: 'exit', lostReason: 'Pas intéressé' },
  { name: 'Non qualifié', kind: 'exit', lostReason: 'Non qualifié' },
];

/** French name of a step. */
export function stepName(key: LeadStageKey): string {
  const step = LEAD_STAGES.find((s) => s.key === key);
  if (!step) throw new Error(`Unknown lead step ${key}`);
  return step.names.fr;
}
