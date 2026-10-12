import { defineModule } from '@/core/modules/define';
import { contractEntity, paymentEntity } from './entities';

export const manifest = defineModule({
  id: 'credit_sales',
  name: 'credit.module.name',
  version: '1.0.0',
  depends: ['contacts', 'products', 'chatter'],
  permissions: [
    'credit_sales.contract.read',
    'credit_sales.contract.write',
    'credit_sales.contract.delete',
    'credit_sales.contract.activate',
    'credit_sales.contract.cancel',
    'credit_sales.payment.read',
    'credit_sales.payment.write',
    // Used by reversePayment (payment correction, requires a reason).
    'credit_sales.payment.delete',
  ],
  entities: [contractEntity, paymentEntity],
  // Events emitted by this module. Handlers: accounting (rebate, penalty, reversal), inventory and purchases (state).
  // ⚠ Penalty and rebate accounting need accountant verification (à vérifier).
  events: {
    emits: [
      'credit_sales.payment.recorded',
      'credit_sales.payment.reversed',
      'credit_sales.contract.activated',
      'credit_sales.contract.state_changed',
      'credit_sales.penalty.charged',
      'credit_sales.amendment.recorded',
    ],
  },
  app: { pillar: 'sales', icon: 'CreditCard', label: 'shell.apps.credit_sales', order: 2 },
  menus: [
    { label: 'credit.menu.contracts', href: '/credit/contracts', perm: 'credit_sales.contract.read', order: 30 },
    { label: 'credit.menu.payments', href: '/credit/payments', perm: 'credit_sales.payment.read', order: 31 },
    { label: 'credit.menu.overdue', href: '/credit/overdue', perm: 'credit_sales.contract.read', order: 32 },
    { label: 'credit.menu.requirements', href: '/credit/requirements', perm: 'credit_sales.contract.write', order: 33 },
    { label: 'credit.menu.clauses', href: '/credit/clauses', perm: 'credit_sales.contract.write', order: 34 },
  ],
});
