import type { EntityDef } from '@/core/entities/types';

// Form and list definition for dealers. Labels are i18n keys under platform.dealers.
export const dealerEntity: EntityDef = {
  name: 'platform.dealer',
  labelField: 'name',
  defaultSort: { field: 'name', dir: 'asc' },
  fields: [
    { name: 'name', type: 'text', label: 'dealers.fields.name', required: true, list: true, search: true },
    { name: 'code', type: 'text', label: 'dealers.fields.code', required: true, list: true, search: true },
    { name: 'commissionBps', type: 'number', label: 'dealers.fields.commissionBps', required: true, list: true },
    {
      name: 'missedPaymentRule',
      type: 'select',
      label: 'dealers.fields.missedPaymentRule',
      required: true,
      list: true,
      options: [
        { value: 'paid_from_collected', label: 'dealers.options.missedPaymentRule.paid_from_collected' },
        { value: 'revora_guarantees', label: 'dealers.options.missedPaymentRule.revora_guarantees' },
      ],
    },
    { name: 'payoutSchedule', type: 'text', label: 'dealers.fields.payoutSchedule', required: true },
    { name: 'faciliteAllowed', type: 'boolean', label: 'dealers.fields.faciliteAllowed', list: true },
    { name: 'agreementRef', type: 'text', label: 'dealers.fields.agreementRef' },
    { name: 'active', type: 'boolean', label: 'dealers.fields.active', list: true },
  ],
};
