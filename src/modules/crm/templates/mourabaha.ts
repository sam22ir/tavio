// Mourabaha commercial process: pure seed data (PDF items 8, 12, 23, 37, Annex A).
// No database access here. The idempotent applier turns this into service calls.

import { LEAD_STAGES, type LeadStageKey } from '../schema';

export interface MourabahaStageTemplate {
  key: LeadStageKey;
  name: string;
  probability: number;
  isWon: boolean;
  fold: boolean;
  requirements: string;
}

// The ten lead steps, in kanban order, with their French names. Livré is the won stage. Exits are not stages:
// a lead that is not interested or not qualified is marked lost with one of MOURABAHA_LOST_REASONS.
export const MOURABAHA_STAGES: readonly MourabahaStageTemplate[] = LEAD_STAGES.map((s) => ({
  key: s.key,
  name: s.names.fr,
  probability: s.probability,
  isWon: s.isWon,
  fold: false,
  requirements: s.requirements,
}));

export const MOURABAHA_LOST_REASONS: readonly string[] = ['Pas intéressé', 'Non qualifié'];

export interface MourabahaActivityTypeTemplate {
  key: string;
  name: string;
  category: 'default' | 'phonecall' | 'upload_file' | 'meeting';
  delayCount: number;
  requireResult: boolean;
}

export const MOURABAHA_ACTIVITY_TYPES: readonly MourabahaActivityTypeTemplate[] = [
  { key: 'call', name: 'Appel', category: 'phonecall', delayCount: 0, requireResult: true },
  { key: 'whatsapp', name: 'WhatsApp', category: 'default', delayCount: 0, requireResult: false },
  { key: 'document_follow_up', name: 'Relance dossier', category: 'upload_file', delayCount: 0, requireResult: false },
];

export interface MourabahaPlanStepTemplate {
  summary: string;
  activityTypeKey: string;
  offsetDays: number;
}

export interface MourabahaPlanTemplate {
  code: 'NR' | 'INJ' | 'INFO' | 'QUAL' | 'INT' | 'DOS' | 'BO' | 'LIV';
  /** The stage that launches this plan when a lead enters it. */
  stage: LeadStageKey;
  name: string;
  steps: readonly MourabahaPlanStepTemplate[];
}

// Offsets in days from item 23. Each step is J+offset from the plan start.
export const MOURABAHA_PLANS: readonly MourabahaPlanTemplate[] = [
  { code: 'NR', stage: 'no_answer', name: 'NR - Ne répond pas', steps: [0, 1, 3, 7, 15].map((d) => ({ summary: 'Relance téléphonique', activityTypeKey: 'call', offsetDays: d })) },
  { code: 'INJ', stage: 'unreachable', name: 'INJ - Injoignable', steps: [0, 1, 3, 7].map((d) => ({ summary: 'Nouvelle tentative', activityTypeKey: 'call', offsetDays: d })) },
  { code: 'INFO', stage: 'info_request', name: 'INFO - Demande d\'information', steps: [2, 5, 10].map((d) => ({ summary: 'Rappel demande d\'information', activityTypeKey: 'call', offsetDays: d })) },
  { code: 'QUAL', stage: 'qualified', name: 'QUAL - Qualification', steps: [{ summary: 'Suivi qualification', activityTypeKey: 'call', offsetDays: 1 }] },
  { code: 'INT', stage: 'interested', name: 'INT - Intéressé', steps: [0, 1, 3].map((d) => ({ summary: 'Suivi WhatsApp et commercial', activityTypeKey: 'whatsapp', offsetDays: d })) },
  { code: 'DOS', stage: 'file_preparing', name: 'DOS - Dossier en attente', steps: [0, 1, 2, 4, 7].map((d) => ({ summary: 'Relance dossier', activityTypeKey: 'document_follow_up', offsetDays: d })) },
  { code: 'BO', stage: 'file_sent', name: 'BO - Suivi back-office', steps: [2, 5, 10].map((d) => ({ summary: 'Suivi de la décision back-office', activityTypeKey: 'call', offsetDays: d })) },
  { code: 'LIV', stage: 'approved', name: 'LIV - Livraison', steps: [0, 2].map((d) => ({ summary: 'Planifier la livraison', activityTypeKey: 'call', offsetDays: d })) },
];

// Plans of the earlier template that are deactivated on a re-run (their stage no longer exists).
export const MOURABAHA_RETIRED_PLANS: readonly string[] = ['SHOW - Showroom'];

export const MOURABAHA_DOCUMENT_REQUIREMENTS: readonly string[] = [
  'CIN',
  'Fiche de paie ou attestation de travail',
  'Relevé bancaire',
  'Chèque',
  'Facture proforma',
];
