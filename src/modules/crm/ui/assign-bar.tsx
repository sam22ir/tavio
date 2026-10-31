'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useActionState, useEffect, useState } from 'react';
import type { AssignState } from '@/modules/crm/actions';
import { Button } from '@/ui/primitives/button';

export interface AssignMember {
  userId: string;
  name: string;
}
export interface AssignTeam {
  id: string;
  name: string;
  memberIds: string[];
}

interface AssignBarProps {
  members: AssignMember[];
  teams: AssignTeam[];
  preview: (prev: AssignState, fd: FormData) => Promise<AssignState>;
  apply: (prev: AssignState, fd: FormData) => Promise<AssignState>;
  /** One lead (its page): no row ticks, pick one target, assign straight away. */
  leadId?: string;
  /** Bulk (the list): ticked rows are submitted through this form id; `query` is what "all matching" re-runs. */
  formId?: string;
  query?: { q?: string; filters: Record<string, string> };
  total?: number;
  /** Shown on the lead page, e.g. "Ammar · Nord". */
  current?: string | null;
  defaultOpen?: boolean;
}

const INITIAL: AssignState = {};

export function AssignBar({ members, teams, preview, apply, leadId, formId = 'assign-form', query, total = 0, current, defaultOpen }: AssignBarProps) {
  const t = useTranslations('crm.ui.assign');
  const router = useRouter();
  const single = leadId !== undefined;
  const [previewState, previewAction, previewing] = useActionState(preview, INITIAL);
  const [applyState, applyAction, applying] = useActionState(apply, INITIAL);
  const [ticked, setTicked] = useState(0);
  const [all, setAll] = useState(false);

  // The split shown by "Check the split" only holds for the selection it was made on.
  const [changeSeq, setChangeSeq] = useState(0);

  // Count the ticked rows (each row exists once per layout, so count distinct ids).
  useEffect(() => {
    if (single) return;
    const onChange = (e: Event) => {
      const t = e.target;
      if (t instanceof HTMLInputElement && t.name === 'ids') setChangeSeq((n) => n + 1);
      // Next tick: the select-all component first makes the two copies of a row agree.
      setTimeout(() => {
        setTicked(new Set([...document.querySelectorAll<HTMLInputElement>('input[type=checkbox][name="ids"]:checked')].map((i) => i.value)).size);
      }, 0);
    };
    document.addEventListener('change', onChange);
    onChange(new Event('change'));
    return () => document.removeEventListener('change', onChange);
  }, [single]);

  useEffect(() => {
    if (!applyState.done) return;
    for (const box of document.querySelectorAll<HTMLInputElement>('input[type=checkbox][name="ids"]')) box.checked = false;
    document.dispatchEvent(new Event('change'));
    router.refresh();
  }, [applyState.at, applyState.done, router]);

  // Whichever result is newer is the one on screen, so a second round starts clean.
  const previewAt = previewState.at ?? 0;
  const applyAt = applyState.at ?? 0;
  const shown = applyAt > previewAt ? applyState : previewState;
  const state = shown;
  const plan = shown.plan;
  const done = shown.done === true;
  const stale = previewState.seq !== changeSeq;
  const canConfirm = !single && shown === previewState && previewState.ok === true && !stale && (plan?.total ?? 0) > 0;
  const errorText = (code?: string, max?: number) => {
    switch (code) {
      case 'NO_TARGET': return t('err_no_target');
      case 'NO_LEADS': return t('err_no_leads');
      case 'TOO_MANY': return t('err_too_many', { max: max ?? 500 });
      case 'FORBIDDEN': return t('err_forbidden');
      default: return t('err_generic');
    }
  };
  const targetType = single ? 'radio' : 'checkbox';
  const selectedLabel = all ? t('all_selected', { count: total }) : t('selected', { count: ticked });

  return (
    <details open={defaultOpen} className="rounded-2xl border-2 border-primary/30 bg-surface p-4">
      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 font-semibold">
        <span>{single ? t('title_single') : t('title')}</span>
        <span className="text-sm font-normal text-muted">
          {single ? (current ? t('current', { who: current }) : t('unassigned')) : selectedLabel}
        </span>
      </summary>

      <form id={formId} action={previewAction} onChange={() => setChangeSeq((n) => n + 1)} className="mt-4 flex flex-col gap-4">
        <input type="hidden" name="seq" value={changeSeq} />
        {single ? <input type="hidden" name="ids" value={leadId} /> : null}
        <input type="hidden" name="onlyOpen" value={single ? 'false' : 'true'} />
        {!single && query ? <input type="hidden" name="query" value={JSON.stringify(query)} /> : null}

        {!single ? (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="scope" value="all" checked={all} onChange={(e) => setAll(e.target.checked)} className="size-4" />
            {t('all_matching', { count: total })}
          </label>
        ) : null}
        {!single ? <p className="text-sm text-muted">{t('hint')}</p> : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium">{t('people')}</legend>
            {members.map((m) => (
              <label key={m.userId} className="flex items-center gap-2 text-sm">
                <input type={targetType} name="target" value={`user:${m.userId}`} className="size-4" />
                {m.name}
              </label>
            ))}
          </fieldset>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium">{t('teams')}</legend>
            {teams.length === 0 ? <p className="text-sm text-muted">{t('no_teams')}</p> : null}
            {teams.map((team) => (
              <label key={team.id} className="flex items-center gap-2 text-sm">
                <input type={targetType} name="target" value={`team:${team.id}`} className="size-4" />
                {team.name}
                <span className="text-muted">({t('members_count', { count: team.memberIds.length })})</span>
              </label>
            ))}
            <label className="mt-2 flex items-center gap-2 text-sm text-muted">
              <input type={targetType} name="target" value="none" className="size-4" />
              {t('unassign')}
            </label>
          </fieldset>
        </div>

        {state.ok === false ? (
          <p role="alert" className="rounded-xl bg-tint-danger p-3 text-sm text-tint-danger-fg">
            {errorText(state.code, state.max)}
          </p>
        ) : null}

        {plan ? (
          <div role="status" className={done ? 'rounded-xl bg-tint-success p-3 text-sm text-tint-success-fg' : 'rounded-xl bg-default p-3 text-sm'}>
            <p className="font-medium">{done ? t('done', { total: plan.total }) : stale ? t('stale') : t('plan_title', { total: plan.total })}</p>
            <ul className="mt-1 flex flex-col gap-0.5">
              {plan.lines.map((l) => (
                <li key={`${l.userId ?? ''}-${l.teamId ?? ''}`} className="tabular-nums">
                  {(l.label || t('cleared')) + ' · ' + l.count}
                </li>
              ))}
            </ul>
            {plan.skipped > 0 ? <p className="mt-1 text-muted">{t('skipped', { count: plan.skipped })}</p> : null}
          </div>
        ) : null}

        <div className="flex flex-wrap gap-2">
          {single ? (
            <Button type="submit" formAction={applyAction} disabled={applying} className="min-h-11">
              {applying ? t('applying') : t('assign')}
            </Button>
          ) : (
            <>
              <Button type="submit" variant={canConfirm ? 'outline' : 'default'} disabled={previewing || applying} className="min-h-11">
                {previewing ? t('previewing') : t('preview')}
              </Button>
              {canConfirm && plan ? (
                <Button type="submit" formAction={applyAction} disabled={applying} className="min-h-11">
                  {applying ? t('applying') : t('confirm', { total: plan.total })}
                </Button>
              ) : null}
            </>
          )}
        </div>
      </form>
    </details>
  );
}
