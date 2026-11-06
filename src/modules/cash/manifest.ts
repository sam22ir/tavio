import { defineModule } from '@/core/modules/define';

// Revora Cash: cash collection and COD custody (docs/cash-api-contract.md). Enabled per company (company_modules 'cash').
export const manifest = defineModule({
  id: 'cash',
  name: 'cash.module.name',
  version: '1.0.0',
  depends: ['platform'],
  permissions: [
    'cash.collection.read',
    'cash.collection.write',
    'cash.collection.collect',
    'cash.remittance.confirm',
    'cash.transfer.confirm',
    'cash.payout.write',
    'cash.deposit.write',
    'cash.statement.read',
  ],
  menus: [],
});
