'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useActionState, useEffect, useState } from 'react';
import type { AssignState } from '@/modules/crm/actions';
import { expandSlots, splitByShares, splitEvenly } from '@/modules/crm/service/split';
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

export function AssignBar({ members, teams, apply, leadId, formId = 'assign-form', query, total = 0, current, defaultOpen }: AssignBarProps) {
  const t = useTranslations('crm.ui.assign');
  const router = useRouter();
  const single = leadId !== undefined;
  const [state, applyAction, applying] = useActionState(apply, INITIAL);
  const [ticked, setTicked] = useState(0);
  const [all, setAll] = useState(false);
  const [targets, setTargets] = useState<string[]>([]);
  const [mode, setMode] = useState<'even' | 'custom'>('even');
  const [shares, setShares] = useState<Record<string, string>>({});

  // A result only describes the selection it was made on; any change hides it.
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
    if (!state.done) return;
    for (const box of document.querySelectorAll<HTMLInputElement>('input[type=checkbox][name="ids"]')) box.checked = false;
    for (const box of document.querySelectorAll<HTMLInputElement>('#assign-form input[name="target"], #assign-form input[name="scope"]')) box.checked = false;
    setTargets([]);
    setAll(false);
    setMode('even');
    document.dispatchEvent(new Event('change'));
    router.refresh();
  }, [state.at, state.done, router]);

  const fresh = state.seq === changeSeq;
  const plan = fresh ? state.plan : undefined;
  const done = fresh && state.done === true;
  const count = all ? total : ticked;
  const slots = single || targets.includes('none') ? [] : expandSlots(targets, members, teams);
  const splitting = slots.length > 1;
  const custom = splitting && mode === 'custom';
  const slotSig = slots.map((x) => x.key).join(',');
  // Picking different people starts the custom shares over.
  useEffect(() => setShares({}), [slotSig]);
  const evenPct = splitEvenly(100, slots.length);
  const pctOf = (i: number) => {
    const raw = shares[slots[i]!.key];
    return raw === undefined ? evenPct[i]! : Number.parseInt(raw, 10) || 0;
  };
  const pcts = slots.map((_, i) => pctOf(i));
  const pctSum = pcts.reduce((a, b) => a + b, 0);
  const counts = custom ? splitByShares(count, pcts) : splitEvenly(count, slots.length);
  const sharesOk = !custom || pctSum === 100;
  const ready = targets.length > 0 && (single || count > 0) && sharesOk;
  const targetNames = targets
    .map((v) =>
      v === 'none'
        ? t('cleared')
        : v.startsWith('user:')
          ? members.find((m) => `user:${m.userId}` === v)?.name
          : teams.find((x) => `team:${x.id}` === v)?.name,
    )
    .filter(Boolean)
    .join(', ');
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

      <form id={formId} action={applyAction} onChange={(e) => {
          setChangeSeq((n) => n + 1);
          const f = e.currentTarget;
          setTargets(new FormData(f).getAll('target').map(String));
        }}
        className="mt-4 flex flex-col gap-4">
        <input type="hidden" name="seq" value={changeSeq} />
        <input type="hidden" name="splitMode" value={custom ? 'custom' : 'even'} />
        {custom ? slots.map((x, i) => <input key={x.key} type="hidden" name="share" value={`${x.key}=${pcts[i]}`} />) : null}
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

        {splitting ? (
          <fieldset className="flex flex-col gap-3 rounded-xl bg-default p-3">
            <legend className="px-1 text-sm font-medium">{t('split_title', { count: slots.length })}</legend>
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2">
                <input type="radio" name="mode" checked={mode === 'even'} onChange={() => setMode('even')} className="size-4" />
                {t('split_even')}
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" name="mode" checked={mode === 'custom'} onChange={() => setMode('custom')} className="size-4" />
                {t('split_custom')}
              </label>
            </div>
            <ul className="flex flex-col gap-2">
              {slots.map((x, i) => (
                <li key={x.key} className="flex items-center justify-between gap-3 text-sm">
                  <span className="truncate">{x.name}</span>
                  <span className="flex items-center gap-3">
                    {custom ? (
                      <label className="flex items-center gap-1">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          inputMode="numeric"
                          aria-label={t('share_label', { name: x.name })}
                          value={shares[x.key] ?? String(evenPct[i])}
                          onChange={(e) => setShares((s) => ({ ...s, [x.key]: e.target.value }))}
                          className="h-9 w-16 rounded-lg border border-border bg-surface px-2 text-end tabular-nums"
                        />
                        %
                      </label>
                    ) : null}
                    <span className="min-w-16 text-end tabular-nums text-muted">{t('leads_n', { count: counts[i] ?? 0 })}</span>
                  </span>
                </li>
              ))}
            </ul>
            {custom ? (
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className={sharesOk ? 'text-muted' : 'text-tint-danger-fg'}>{sharesOk ? t('shares_ok') : t('shares_sum', { sum: pctSum })}</span>
                <button type="button" className="underline" onClick={() => setShares({})}>
                  {t('split_reset')}
                </button>
              </div>
            ) : null}
          </fieldset>
        ) : null}

        {fresh && state.ok === false ? (
          <p role="alert" className="rounded-xl bg-tint-danger p-3 text-sm text-tint-danger-fg">
            {errorText(state.code, state.max)}
          </p>
        ) : null}

        {plan ? (
          <div role="status" className="rounded-xl bg-tint-success p-3 text-sm text-tint-success-fg">
            <p className="font-medium">{t('done', { total: plan.total })}</p>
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

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" formAction={applyAction} disabled={applying || !ready} className="min-h-11">
            {applying ? t('applying') : single ? t('assign') : t('assign_n', { total: count })}
          </Button>
          {!ready ? (
            <span className="text-sm text-muted">{targets.length === 0 ? t('pick_target') : !sharesOk ? t('shares_sum', { sum: pctSum }) : t('pick_leads')}</span>
          ) : !single && !done && !splitting ? (
            <span className="text-sm text-muted">{targetNames}</span>
          ) : null}
        </div>
      </form>
    </details>
  );
}
