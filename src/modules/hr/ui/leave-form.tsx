'use client';
import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { useFormErrorToast } from '@/ui/feedback/use-form-error-toast';
import type { FormState } from '@/core/entities/types';
import { Button } from '@/ui/primitives/button';
import { Input } from '@/ui/primitives/input';
import { Label } from '@/ui/primitives/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/primitives/select';

export interface SelectOption { value: string; label: string }

/** New leave request. Days are computed by the server from the two dates. */
export function LeaveRequestForm({
  action,
  employees,
  types,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  employees: SelectOption[];
  types: SelectOption[];
}) {
  const t = useTranslations('hr');
  const [state, formAction, pending] = useActionState<FormState, FormData>(action, {});
  useFormErrorToast(state, state.ok === false ? (state.message ?? '') : '');
  const err = (name: string) => state.fieldErrors?.[name];
  return (
    <form action={formAction} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <div className="flex flex-col gap-1.5">
        <Select name="employeeId" label={t('fields.employee')} required placeholder={t('fields.choose')}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            {employees.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {err('employeeId') ? <p className="text-xs text-danger">{err('employeeId')}</p> : null}
      </div>
      <div className="flex flex-col gap-1.5">
        <Select name="typeId" label={t('fields.leaveType')} required placeholder={t('fields.choose')}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            {types.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {err('typeId') ? <p className="text-xs text-danger">{err('typeId')}</p> : null}
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="fromDate">{t('fields.fromDate')}</Label>
        <Input id="fromDate" name="fromDate" type="date" required />
        {err('fromDate') ? <p className="text-xs text-danger">{err('fromDate')}</p> : null}
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="toDate">{t('fields.toDate')}</Label>
        <Input id="toDate" name="toDate" type="date" required />
        {err('toDate') ? <p className="text-xs text-danger">{err('toDate')}</p> : null}
      </div>
      <div className="flex flex-col gap-1.5 sm:col-span-2">
        <Label htmlFor="reason">{t('fields.reason')}</Label>
        <Input id="reason" name="reason" />
      </div>
      {state.ok === false && state.message ? (
        <p role="alert" className="text-sm text-danger sm:col-span-2">
          {state.message}
        </p>
      ) : null}
      <div className="sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {t('actions.createRequest')}
        </Button>
      </div>
    </form>
  );
}

/** Adds a leave type such as annual leave or sick leave. */
export function LeaveTypeForm({
  action,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
}) {
  const t = useTranslations('hr');
  const [state, formAction, pending] = useActionState<FormState, FormData>(action, {});
  useFormErrorToast(state, state.ok === false ? (state.message ?? '') : '');
  return (
    <form action={formAction} className="flex flex-col gap-3 sm:flex-row sm:items-end">
      <div className="flex flex-1 flex-col gap-1.5">
        <Label htmlFor="leave-type-name">{t('fields.leaveTypeName')}</Label>
        <Input id="leave-type-name" name="name" required />
      </div>
      <Button type="submit" variant="outline" disabled={pending}>
        {t('actions.addLeaveType')}
      </Button>
      {state.ok === false && state.message ? (
        <p role="alert" className="text-sm text-danger">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
