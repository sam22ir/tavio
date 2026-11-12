'use client';

import { useActionState, useEffect, useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useFormErrorToast } from '@/ui/feedback/use-form-error-toast';
import type { FormState } from '@/core/entities/types';
import { ACTION_NAMES } from '../config';
import { OPS } from '../conditions';
import { TIME_ENTITIES, UPDATE_ENTITIES } from '../fields';
import { TRIGGER_EVENTS } from '../config';
import { Input } from '@/ui/primitives/input';
import { Label } from '@/ui/primitives/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/primitives/select';
import { Textarea } from '@/ui/primitives/textarea';

export interface RuleDefaults {
  id?: string;
  name?: string;
  kind?: string;
  triggerEvent?: string;
  timeEntity?: string;
  dateField?: string;
  delayDays?: number;
  condField?: string;
  condOp?: string;
  condValue?: string;
  action?: string;
  entity?: string;
  recordIdField?: string;
  typeKey?: string;
  summary?: string;
  dueInDays?: number;
  body?: string;
  url?: string;
  planId?: string;
  ownerField?: string;
  cancelPrevious?: boolean;
  updates?: string;
  steps?: string;
  active?: boolean;
}

const field = 'flex flex-col gap-1 text-sm';
const section = 'flex flex-col gap-3 rounded-2xl bg-surface-secondary p-4 sm:col-span-2';
const sectionGrid = 'grid gap-3 sm:grid-cols-2';

/** Label + control pair: the render prop receives the id that ties the Label to the control. */
function Field({ label, className, children }: { label: React.ReactNode; className?: string; children: (id: string) => React.ReactNode }) {
  const id = useId();
  return (
    <div className={className ? `${field} ${className}` : field}>
      <Label htmlFor={id}>{label}</Label>
      {children(id)}
    </div>
  );
}

function Section({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <fieldset className={section}>
      <legend className="sr-only">{title}</legend>
      <h3 className="flex items-center gap-2 text-sm font-semibold" aria-hidden="true">
        <span className="flex size-6 items-center justify-center rounded-full bg-accent text-xs text-accent-foreground">{n}</span>
        {title}
      </h3>
      <div className={sectionGrid}>{children}</div>
    </fieldset>
  );
}

export function RuleForm({
  action,
  defaults = {},
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  defaults?: RuleDefaults;
}) {
  const t = useTranslations('automation');
  const formId = useId();
  const router = useRouter();
  const [state, formAction, pending] = useActionState<FormState, FormData>(action, {});
  useFormErrorToast(state, state.ok === false && state.message ? t('errors.invalid') : '');
  const [kind, setKind] = useState(defaults.kind ?? 'event');
  const [chosenAction, setChosenAction] = useState<string>(defaults.action ?? ACTION_NAMES[0] ?? 'webhook');

  useEffect(() => {
    if (state.redirectTo) router.push(state.redirectTo);
  }, [state.redirectTo, router]);

  const err = (key: string) => state.fieldErrors?.[key];
  const usesEntity = ['create_activity', 'post_note', 'update_record', 'launch_activity_plan', 'cancel_activity_plans'].includes(chosenAction);

  return (
    <form action={formAction} className="grid gap-4 sm:grid-cols-2">
      {defaults.id ? <Input type="hidden" name="id" value={defaults.id} /> : null}
      <Field label={t('fields.name')} className="sm:col-span-2">
        {(id) => (
          <>
            <Input id={id} name="name" required maxLength={120} defaultValue={defaults.name} />
            {err('name') ? <span role="alert" className="text-danger">{err('name')}</span> : null}
          </>
        )}
      </Field>
      <Section n={1} title={t('sections.when')}>
      <Select name="kind" label={t('fields.kind')} value={kind} onValueChange={setKind}>
        <SelectTrigger><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="event">{t('kinds.event')}</SelectItem>
          <SelectItem value="time">{t('kinds.time')}</SelectItem>
        </SelectContent>
      </Select>
      {kind === 'time' ? (
        <div className={`${field} sm:col-span-2`} role="group" aria-labelledby={`${formId}-when-date`}>
          <span id={`${formId}-when-date`} className="font-medium">{t('fields.whenDate')}</span>
          <div className="grid gap-2 sm:grid-cols-3">
            <Select name="timeEntity" aria-label={t('fields.whenDate')} defaultValue={defaults.timeEntity ?? TIME_ENTITIES[0]}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {TIME_ENTITIES.map((e) => (
                  <SelectItem key={e} value={e}>{t(`timeEntities.${e}`)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input name="dateField" aria-label={t('fields.whenDate')} placeholder="stage_entered_at" defaultValue={defaults.dateField} maxLength={60} />
            <Input name="delayDays" aria-label={t('fields.delayDays')} type="number" min={0} max={3650} placeholder={t('fields.delayDays')} defaultValue={defaults.delayDays ?? 0} />
          </div>
          <span className="text-xs text-muted">{t('hints.time')}</span>
          {err('timeConfig') ? <span role="alert" className="text-danger">{t('errors.timeConfig')}</span> : null}
        </div>
      ) : (
        <Select name="triggerEvent" label={t('fields.triggerEvent')} required={kind === 'event'} defaultValue={defaults.triggerEvent ?? TRIGGER_EVENTS[0]}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            {TRIGGER_EVENTS.map((e) => (
              <SelectItem key={e} value={e}>{t(`triggers.${e.replaceAll(".", "_")}`)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      </Section>
      <Section n={2} title={t('sections.if')}>
      <div className={`${field} sm:col-span-2`}>
        <div className="grid gap-2 sm:grid-cols-3">
          <Input name="condField" aria-label={t('fields.condField')} placeholder={t('fields.condField')} defaultValue={defaults.condField} maxLength={100} />
          <Select name="condOp" aria-label={t('fields.condOp')} defaultValue={defaults.condOp ?? 'eq'}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {OPS.map((o) => (
                <SelectItem key={o} value={o}>{t(`ops.${o}`)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input name="condValue" aria-label={t('fields.condValue')} placeholder={t('fields.condValue')} defaultValue={defaults.condValue} maxLength={200} />
        </div>
        <span className="text-xs text-muted">{t('hints.condition')}</span>
      </div>
      </Section>
      <Section n={3} title={t('sections.then')}>
      <Select name="action" label={t('fields.action')} required value={chosenAction} onValueChange={setChosenAction}>
        <SelectTrigger><SelectValue /></SelectTrigger>
        <SelectContent>
          {ACTION_NAMES.map((a) => (
            <SelectItem key={a} value={a}>{t(`actions.${a}`)}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      {usesEntity ? (
        <Field label={t('fields.entity')}>
          {(id) => (
            <>
              <Input
                id={id}
                name="entity"
                list={chosenAction === 'update_record' ? 'automation-update-entities' : undefined}
                placeholder={chosenAction === 'update_record' ? 'lead' : 'sales.order'}
                defaultValue={defaults.entity}
                maxLength={60}
              />
              {chosenAction === 'update_record' ? (
                <datalist id="automation-update-entities">
                  {UPDATE_ENTITIES.map((e) => <option key={e} value={e} />)}
                </datalist>
              ) : null}
            </>
          )}
        </Field>
      ) : null}
      {usesEntity ? (
        <Field label={t('fields.recordIdField')}>
          {(id) => <Input id={id} name="recordIdField" placeholder="orderId" defaultValue={defaults.recordIdField ?? (kind === 'time' ? 'id' : '')} maxLength={100} />}
        </Field>
      ) : null}
      {chosenAction === 'create_activity' ? (
        <>
          <Field label={t('fields.typeKey')}>
            {(id) => <Input id={id} name="typeKey" defaultValue={defaults.typeKey} maxLength={60} />}
          </Field>
          <Field label={t('fields.summary')}>
            {(id) => <Input id={id} name="summary" defaultValue={defaults.summary} maxLength={200} />}
          </Field>
          <Field label={t('fields.dueInDays')}>
            {(id) => <Input id={id} name="dueInDays" type="number" min={0} max={365} defaultValue={defaults.dueInDays ?? 0} />}
          </Field>
        </>
      ) : null}
      {chosenAction === 'launch_activity_plan' ? (
        <>
          <Field label={t('fields.planId')}>
            {(id) => <Input id={id} name="planId" defaultValue={defaults.planId} maxLength={60} />}
          </Field>
          <Field label={t('fields.ownerField')}>
            {(id) => <Input id={id} name="ownerField" placeholder="ownerId" defaultValue={defaults.ownerField} maxLength={100} />}
          </Field>
          <Input name="cancelPrevious" type="checkbox" label={t('fields.cancelPrevious')} defaultChecked={defaults.cancelPrevious ?? true} className="text-sm sm:col-span-2" />
        </>
      ) : null}
      {chosenAction === 'update_record' ? (
        <Field label={t('fields.updates')} className="sm:col-span-2">
          {(id) => (
            <>
              <Textarea id={id} name="updates" rows={3} defaultValue={defaults.updates} />
              <span className="text-xs text-muted">{t('hints.updates')}</span>
            </>
          )}
        </Field>
      ) : null}
      {chosenAction === 'multi' ? (
        <Field label={t('fields.steps')} className="sm:col-span-2">
          {(id) => (
            <>
              <Textarea id={id} name="steps" rows={5} defaultValue={defaults.steps} className="font-mono" />
              <span className="text-xs text-muted">{t('hints.steps')}</span>
            </>
          )}
        </Field>
      ) : null}
      {chosenAction === 'post_note' ? (
        <Field label={t('fields.body')} className="sm:col-span-2">
          {(id) => (
            <>
              <Textarea id={id} name="body" rows={3} maxLength={2000} defaultValue={defaults.body} />
              <span className="text-xs text-muted">{t('hints.body')}</span>
            </>
          )}
        </Field>
      ) : null}
      {chosenAction === 'webhook' ? (
        <Field label={t('fields.url')} className="sm:col-span-2">
          {(id) => <Input id={id} name="url" type="url" placeholder="https://" maxLength={500} defaultValue={defaults.url} />}
        </Field>
      ) : null}
      </Section>
      <Input name="active" type="checkbox" label={t('fields.active')} defaultChecked={defaults.active ?? true} className="min-h-11 text-sm sm:col-span-2" />
      {err('actionConfig') ? <p role="alert" className="text-sm text-danger sm:col-span-2">{t('errors.actionConfig')}</p> : null}
      {state.ok === false && state.message ? (
        <p role="alert" className="text-sm text-danger sm:col-span-2">{t('errors.invalid')}</p>
      ) : null}
      <div className="sm:col-span-2">
        <button type="submit" disabled={pending} className="inline-flex h-11 items-center rounded-full bg-accent px-6 text-sm font-medium text-accent-foreground transition-opacity disabled:opacity-50">
          {t('save')}
        </button>
      </div>
    </form>
  );
}
