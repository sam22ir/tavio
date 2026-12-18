import { describe, expect, it } from 'vitest';
import {
  MOURABAHA_ACTIVITY_TYPES,
  MOURABAHA_DOCUMENT_REQUIREMENTS,
  MOURABAHA_LOST_REASONS,
  MOURABAHA_PLANS,
  MOURABAHA_STAGES,
} from './mourabaha';
import { DEFAULT_PIPELINE } from '../schema';
import { LEAD_STAGE_ALIASES } from '../lead-steps';
import { stageLabel } from '../stage-names';

describe('Mourabaha stages', () => {
  it('has the ten lead steps in order', () => {
    expect(MOURABAHA_STAGES.map((s) => s.name)).toEqual([
      'Nouveau lead',
      'Ne répond pas',
      'Injoignable',
      'Demande d\'information',
      'Qualifié',
      'Intéressé',
      'Préparation du dossier',
      'Dossier envoyé au back-office',
      'Accordé',
      'Livré',
    ]);
  });

  it('marks only Livré as won, folds nothing, and raises probability up to 100', () => {
    expect(MOURABAHA_STAGES.filter((s) => s.isWon).map((s) => s.name)).toEqual(['Livré']);
    expect(MOURABAHA_STAGES.filter((s) => s.fold)).toEqual([]);
    expect(MOURABAHA_STAGES.at(-1)?.probability).toBe(100);
  });

  it('gives every stage a requirements hint and a 0-100 probability', () => {
    for (const s of MOURABAHA_STAGES) {
      expect(s.requirements.length).toBeGreaterThan(0);
      expect(s.probability).toBeGreaterThanOrEqual(0);
      expect(s.probability).toBeLessThanOrEqual(100);
    }
  });

  it('uses the same steps as the default pipeline', () => {
    expect(DEFAULT_PIPELINE.stages.map((s) => s.names.fr)).toEqual(MOURABAHA_STAGES.map((s) => s.name));
    expect(DEFAULT_PIPELINE.stages.map((s) => s.position)).toEqual(MOURABAHA_STAGES.map((_, i) => i));
  });

  it('shows the steps in the viewer language', () => {
    expect(stageLabel('Livré', 'en')).toBe('Delivered');
    expect(stageLabel('Livré', 'ar')).toBe('تم التسليم');
    expect(stageLabel('New lead', 'fr')).toBe('Nouveau lead');
    expect(stageLabel('Gagné', 'en')).toBe('Won');
    expect(stageLabel('Custom stage', 'ar')).toBe('Custom stage');
  });

  it('maps every stage of the earlier default pipeline, in its three languages', () => {
    const kept = new Set(MOURABAHA_STAGES.map((s) => s.name));
    for (const name of ['Nouveau', 'New', 'جديد', 'Qualifié', 'Qualified', 'مؤهل', 'Proposition', 'Proposal', 'عرض', 'Gagné', 'Won', 'مربوح']) {
      expect(kept.has(name) || LEAD_STAGE_ALIASES.some((a) => a.name === name)).toBe(true);
    }
    expect(LEAD_STAGE_ALIASES.filter((a) => a.name === 'Won')).toEqual([{ name: 'Won', kind: 'rename', to: 'delivered' }]);
  });

  it('has each alias name once and never aliases a step name', () => {
    const names = LEAD_STAGE_ALIASES.map((a) => a.name);
    expect(new Set(names).size).toBe(names.length);
    const steps = new Set(MOURABAHA_STAGES.map((s) => s.name));
    for (const n of names) expect(steps.has(n)).toBe(false);
  });

  it('maps every stage of the earlier 13-stage template', () => {
    const kept = new Set(MOURABAHA_STAGES.map((s) => s.name));
    const keys = new Set(MOURABAHA_STAGES.map((s) => s.key));
    const old = [
      'Nouveau Lead', 'Déjà contacté', 'Ne répond pas', 'Injoignable', 'Demande d\'information', 'Qualifié', 'Intéressé',
      'Orienté showroom', 'En attente de l\'envoi du dossier', 'Dossier reçu', 'Transmis BO', 'Pas intéressé', 'Non qualifié',
    ];
    for (const name of old) {
      const retired = LEAD_STAGE_ALIASES.find((r) => r.name === name);
      expect(kept.has(name) || retired !== undefined).toBe(true);
      if (retired && retired.kind !== 'exit') expect(keys.has(retired.to)).toBe(true);
      if (retired?.kind === 'exit') expect(MOURABAHA_LOST_REASONS).toContain(retired.lostReason);
    }
  });
});

describe('Mourabaha plans (item 23)', () => {
  const offsets = (code: string): number[] =>
    MOURABAHA_PLANS.find((p) => p.code === code)?.steps.map((s) => s.offsetDays) ?? [];

  it('has one plan per follow-up stage', () => {
    expect(MOURABAHA_PLANS.map((p) => p.code)).toEqual(['NR', 'INJ', 'INFO', 'QUAL', 'INT', 'DOS', 'BO', 'LIV']);
    const keys = new Set(MOURABAHA_STAGES.map((s) => s.key));
    for (const p of MOURABAHA_PLANS) expect(keys.has(p.stage)).toBe(true);
    expect(new Set(MOURABAHA_PLANS.map((p) => p.stage)).size).toBe(MOURABAHA_PLANS.length);
  });

  it('uses the item 23 day offsets', () => {
    expect(offsets('NR')).toEqual([0, 1, 3, 7, 15]);
    expect(offsets('INJ')).toEqual([0, 1, 3, 7]);
    expect(offsets('INFO')).toEqual([2, 5, 10]);
    expect(offsets('QUAL')).toEqual([1]);
    expect(offsets('INT')).toEqual([0, 1, 3]);
    expect(offsets('DOS')).toEqual([0, 1, 2, 4, 7]);
    expect(offsets('BO')).toEqual([2, 5, 10]);
    expect(offsets('LIV')).toEqual([0, 2]);
  });

  it('only references activity types that exist', () => {
    const keys = new Set(MOURABAHA_ACTIVITY_TYPES.map((t) => t.key));
    for (const plan of MOURABAHA_PLANS) {
      for (const step of plan.steps) expect(keys.has(step.activityTypeKey)).toBe(true);
    }
  });
});

describe('Mourabaha seed lists', () => {
  it('has the two lost reasons and the call type requiring a result', () => {
    expect(MOURABAHA_LOST_REASONS).toEqual(['Pas intéressé', 'Non qualifié']);
    expect(MOURABAHA_ACTIVITY_TYPES.find((t) => t.key === 'call')).toMatchObject({ category: 'phonecall', requireResult: true });
  });

  it('lists the five default document requirements', () => {
    expect(MOURABAHA_DOCUMENT_REQUIREMENTS).toHaveLength(5);
  });
});
