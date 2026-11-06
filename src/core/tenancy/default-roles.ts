// Seeded roles for every new company (DATA_MODEL.md 2.4, task W2-E).
export type DefaultRoleKey = 'owner' | 'admin' | 'manager' | 'staff' | 'dealer' | 'courier';

export interface DefaultRole {
  readonly key: DefaultRoleKey;
  readonly name: string;
  readonly permissions: readonly string[];
}

export const DEFAULT_ROLES: readonly DefaultRole[] = [
  { key: 'owner', name: 'Owner', permissions: ['*'] },
  { key: 'admin', name: 'Admin', permissions: ['*'] },
  {
    key: 'manager',
    name: 'Manager',
    // No products.* wildcard: it would match products.product.approve. Only owner and admin (*) approve.
    permissions: [
      'contacts.*',
      'products.product.read',
      'products.product.write',
      'products.product.delete',
      'products.category.read',
      'products.category.write',
      'products.category.delete',
      'credit_sales.*',
      'crm.*',
      'settings.read',
    ],
  },
  {
    key: 'staff',
    name: 'Staff',
    permissions: [
      'contacts.partner.read',
      'contacts.partner.write',
      'products.product.read',
      'credit_sales.contract.read',
      'credit_sales.payment.write',
      'crm.lead.*',
    ],
  },
  // Dealer users (marketplace). Scoped to their dealer by memberships.dealer_id and the dealer RLS policies.
  // No crm or customer data: leads and partners are not granted in Phase 1.
  {
    key: 'dealer',
    name: 'Dealer',
    permissions: ['products.product.read', 'products.product.write', 'products.category.read', 'sales.order.read'],
  },
  // Revora Cash couriers: normal CRM users who only collect cash on assigned orders (docs/cash-api-contract.md).
  {
    key: 'courier',
    name: 'Courier',
    permissions: ['cash.collection.collect'],
  },
];

// Modules enabled for every new company.
export const DEFAULT_MODULES: readonly string[] = [
  'core',
  'contacts',
  'products',
  'l10n_dz',
  'chatter',
  'credit_sales',
  'crm',
  'sales',
  'invoicing',
  'inventory',
  'purchases',
  'accounting',
  'pos',
  'hr',
  'projects',
  'helpdesk',
  'website',
  'marketing',
  'platform',
  'automation',
  'subscriptions',
  'ai_features',
  'cash',
];
