/** Revora Cash paths (docs/cash-api-contract.md). Money is a decimal string of integer cents. Creates answer 201, actions 200. */
function cashPaths(idParam: Record<string, unknown>, pageParams: unknown[]): Record<string, unknown> {
  const body = (summary: string, properties: Record<string, unknown>, required: string[] = []) => ({
    required: true,
    content: { 'application/json': { schema: { type: 'object', required, properties } } },
  });
  const cents = { type: 'string', pattern: '^(0|[1-9][0-9]{0,17})$', description: 'Integer centimes, decimal string' };
  const uuid = { type: 'string', format: 'uuid' };
  const key = { type: 'string', minLength: 8, maxLength: 64, description: 'Optional idempotency key' };
  const read = (summary: string, description: string, extra: Record<string, unknown> = {}) => ({
    summary,
    'x-scope': 'cash:read',
    ...extra,
    responses: { '200': { description }, '401': { description: 'Missing or invalid API key' }, '403': { description: 'Key lacks the scope, or the module is disabled' } },
  });
  const write = (summary: string, created: boolean, requestBody: unknown, parameters?: unknown[]) => ({
    summary,
    'x-scope': 'cash:write',
    ...(parameters ? { parameters } : {}),
    requestBody,
    responses: {
      [created ? '201' : '200']: { description: created ? 'Created' : 'Updated' },
      '400': { description: 'Validation error (VALIDATION)' },
      '403': { description: 'FORBIDDEN (wrong courier, confirmer equals courier) or MODULE_DISABLED' },
      '409': { description: 'STATE (wrong state for the action) or EXCEEDS_BALANCE' },
    },
  });
  const withId = [idParam];
  return {
    '/api/v1/cash/dealers': { get: read('List dealers for Revora Cash', 'Dealers: { data: [{ id, name, code, commissionBps, active }] }') },
    '/api/v1/cash/couriers': { get: read('List active couriers', 'Couriers: { data: [{ id, name, phone }] }') },
    '/api/v1/cash/balances': { get: read('Cash desk, bank, courier custody and dealer balances', 'Balances (money as strings)') },
    '/api/v1/cash/collections': {
      get: read('List collections', 'Page: { data: CashCollection[], limit, offset }', { parameters: [...pageParams, { name: 'state', in: 'query', schema: { type: 'string' } }, { name: 'courierId', in: 'query', schema: uuid }, { name: 'dealerId', in: 'query', schema: uuid }, { name: 'method', in: 'query', schema: { type: 'string', enum: ['cod', 'transfer'] } }, { name: 'q', in: 'query', schema: { type: 'string' } }] }),
      post: write('Create a collection (expected)', true, body('create', {
        method: { type: 'string', enum: ['cod', 'transfer'] }, expectedCents: cents, customerName: { type: 'string' }, orderRef: { type: 'string' },
        customerPhone: { type: 'string' }, customerAddress: { type: 'string' }, wilaya: { type: 'string' }, dealerId: uuid, orderId: uuid, createdBy: uuid, idempotencyKey: key,
      }, ['method', 'expectedCents', 'customerName', 'orderRef'])),
    },
    '/api/v1/cash/collections/{id}': { get: read('Read a collection', 'Collection: { data: CashCollection }', { parameters: withId }) },
    '/api/v1/cash/collections/{id}/assign': { post: write('Assign a COD collection to a courier', false, body('assign', { courierId: uuid, idempotencyKey: key }, ['courierId']), withId) },
    '/api/v1/cash/collections/{id}/collect': { post: write('Courier collects the full amount', false, body('collect', { courierId: uuid, collectedCents: cents, idempotencyKey: key }, ['courierId', 'collectedCents']), withId) },
    '/api/v1/cash/collections/{id}/fail': { post: write('Courier could not deliver (reason required)', false, body('fail', { reason: { type: 'string' }, courierId: uuid }, ['reason']), withId) },
    '/api/v1/cash/collections/{id}/cancel': { post: write('Cancel an expected or assigned collection', false, body('cancel', { reason: { type: 'string' } }), withId) },
    '/api/v1/cash/collections/{id}/receive': { post: write('Record a transfer received (difference kept, review flagged)', false, body('receive', { amountCents: cents, bankRef: { type: 'string' }, confirmedBy: uuid }, ['amountCents', 'bankRef', 'confirmedBy']), withId) },
    '/api/v1/cash/remittances': {
      get: read('List courier remittances', 'Page: { data: Remittance[], limit, offset }', { parameters: [...pageParams, { name: 'courierId', in: 'query', schema: uuid }] }),
      post: write('Record a courier remittance (or an empty-list settlement)', true, body('remit', {
        courierId: uuid, collectionIds: { type: 'array', items: uuid, maxItems: 200 }, countedCents: cents, confirmedBy: uuid, discrepancyNote: { type: 'string' }, idempotencyKey: key,
      }, ['courierId', 'collectionIds', 'countedCents', 'confirmedBy'])),
    },
    '/api/v1/cash/deposits': {
      get: read('List cash desk deposits', 'Page: { data: Deposit[], limit, offset }', { parameters: pageParams }),
      post: write('Deposit cash from the desk to the bank', true, body('deposit', { amountCents: cents, bankRef: { type: 'string' }, depositedBy: uuid, idempotencyKey: key }, ['amountCents', 'depositedBy'])),
    },
    '/api/v1/cash/deposits/{id}/reverse': { post: write('Reverse a posted deposit', false, body('reverse', { reason: { type: 'string' }, reversedBy: uuid }, ['reason', 'reversedBy']), withId) },
    '/api/v1/cash/payouts': {
      get: read('List dealer payouts', 'Page: { data: Payout[], limit, offset }', { parameters: [...pageParams, { name: 'dealerId', in: 'query', schema: uuid }] }),
      post: write('Pay a dealer (cannot exceed the eligible balance)', true, body('payout', { dealerId: uuid, amountCents: cents, method: { type: 'string', enum: ['cash', 'bank'] }, reference: { type: 'string' }, paidBy: uuid, idempotencyKey: key }, ['dealerId', 'amountCents', 'method', 'paidBy'])),
    },
    '/api/v1/cash/payouts/{id}/reverse': { post: write('Reverse a posted payout', false, body('reverse', { reason: { type: 'string' }, reversedBy: uuid }, ['reason', 'reversedBy']), withId) },
    '/api/v1/cash/dealers/{id}/statement': {
      get: read('Dealer statement (no customer personal data)', 'Statement: { data: { dealer, totals, rows, payouts } }', {
        parameters: [idParam, { name: 'from', in: 'query', schema: { type: 'string', format: 'date' } }, { name: 'to', in: 'query', schema: { type: 'string', format: 'date' } }],
      }),
    },
  };
}

/** OpenAPI 3.1 description of the public REST API (W5-K). Pure: no I/O. */
export function buildOpenApiDocument(baseUrl: string): Record<string, unknown> {
  const pageParams = [
    { name: 'limit', in: 'query', required: false, schema: { type: 'integer', minimum: 1, maximum: 100, default: 50 } },
    { name: 'offset', in: 'query', required: false, schema: { type: 'integer', minimum: 0, default: 0 } },
  ];
  const idParam = { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } };
  const ok = (description: string, ref: string) => ({
    '200': { description, content: { 'application/json': { schema: { $ref: ref } } } },
    '401': { description: 'Missing or invalid API key' },
    '403': { description: 'Key lacks the required scope' },
  });
  return {
    openapi: '3.1.0',
    info: { title: 'Revora REST API', version: '1.0.0' },
    servers: [{ url: baseUrl }],
    security: [{ bearerAuth: [] }],
    components: {
      securitySchemes: {
        bearerAuth: { type: 'http', scheme: 'bearer', description: 'API key starting with tav_' },
      },
      schemas: {
        Page: {
          type: 'object',
          properties: { data: { type: 'array', items: {} }, limit: { type: 'integer' }, offset: { type: 'integer' } },
        },
        Contact: { type: 'object' },
        Product: { type: 'object' },
        Invoice: { type: 'object' },
        Category: { type: 'object', properties: { id: { type: 'string' }, name: { type: 'string' }, nameAr: { type: ['string', 'null'] }, code: { type: ['string', 'null'] }, parentId: { type: ['string', 'null'] } } },
        ProductPatch: {
          type: 'object',
          properties: {
            name: { type: 'string' }, nameAr: { type: ['string', 'null'] }, description: { type: ['string', 'null'] },
            salePriceCents: { type: 'string', description: 'Centimes, decimal string' }, categoryId: { type: ['string', 'null'], format: 'uuid' },
            published: { type: 'boolean' }, photos: { type: 'array', items: { type: 'string', format: 'uri' }, maxItems: 20 },
            badges: { type: 'array', items: { type: 'string' }, maxItems: 10 }, active: { type: 'boolean' },
          },
          additionalProperties: false,
        },
        FinanceSettings: {
          type: 'object',
          properties: {
            marginPercentPerYear: { type: 'string', description: 'Percent per year, up to 4 decimals' },
            minMonths: { type: 'integer' }, maxMonths: { type: 'integer' }, stepMonths: { type: 'integer' },
            minBasketCents: { type: 'string', description: 'Centimes, decimal string' }, maxSalaryRatioPercent: { type: 'integer' },
            installmentMultipliers: {
              type: ['object', 'null'],
              description: 'Optional instalment table: one key per allowed duration (minMonths..maxMonths by stepMonths), value a decimal string 0.x (up to 10 decimals, in (0, 1]). Null uses the margin formula. Monthly = round half up(cash x multiplier) to whole DA; the first instalment is paid at signing.',
              additionalProperties: { type: 'string' },
            },
          },
        },
      },
    },
    paths: {
      '/api/v1/contacts': {
        get: { summary: 'List contacts', 'x-scope': 'contacts:read', parameters: pageParams, responses: ok('Contacts', '#/components/schemas/Page') },
      },
      '/api/v1/products': {
        get: { summary: 'List products (published=1: storefront-visible, active AND published)', 'x-scope': 'products:read', parameters: [...pageParams, { name: 'published', in: 'query', required: false, schema: { type: 'string', enum: ['1'] } }], responses: ok('Products', '#/components/schemas/Page') },
        post: {
          summary: 'Create a product',
          'x-scope': 'products:write',
          requestBody: {
            required: true,
            content: { 'application/json': { schema: { type: 'object', required: ['name', 'kind', 'uomId', 'salePrice'] } } },
          },
          responses: { '201': { description: 'Created' }, '400': { description: 'Validation error' } },
        },
      },
      '/api/v1/leads': {
        post: {
          summary: 'Create a CRM lead (used by the Revora Facilité storefront)',
          'x-scope': 'leads:write',
          requestBody: {
            required: true,
            content: { 'application/json': { schema: { type: 'object', required: ['name', 'phone', 'employment', 'salaryPaidVia', 'netSalaryDzd', 'months', 'cashTotalDzd', 'financedTotalDzd', 'monthlyDzd', 'items'] } } },
          },
          responses: { '201': { description: 'Created: { data: { id, reference } }' }, '400': { description: 'Validation error' } },
        },
      },
      '/api/v1/products/{id}': {
        put: { summary: 'Update a product (partial; omitted fields keep their value)', 'x-scope': 'products:write', parameters: [idParam], requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/ProductPatch' } } } }, responses: { '200': { description: 'Updated: { data: { id } }' }, '400': { description: 'Validation error' }, '404': { description: 'Not found' } } },
        patch: { summary: 'Update a product (same as PUT)', 'x-scope': 'products:write', parameters: [idParam], requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/ProductPatch' } } } }, responses: { '200': { description: 'Updated: { data: { id } }' }, '400': { description: 'Validation error' }, '404': { description: 'Not found' } } },
      },
      '/api/v1/categories': {
        get: { summary: 'List product categories', 'x-scope': 'products:read', responses: ok('Categories', '#/components/schemas/Category') },
        post: { summary: 'Create a category', 'x-scope': 'products:write', requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['name'] } } } }, responses: { '201': { description: 'Created: { data: { id } }' }, '400': { description: 'Validation error' } } },
      },
      '/api/v1/categories/{id}': {
        patch: { summary: 'Update a category', 'x-scope': 'products:write', parameters: [idParam], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object' } } } }, responses: { '200': { description: 'Updated: { data: { id } }' }, '400': { description: 'Validation error' }, '404': { description: 'Not found' } } },
      },
      '/api/v1/leads/{id}': {
        get: { summary: 'Read a CRM lead', 'x-scope': 'leads:read', parameters: [idParam], responses: { '200': { description: 'Lead: { data: { id, reference, status, stage, createdAt } }' }, '404': { description: 'Not found' } } },
      },
      '/api/v1/finance-settings': {
        get: { summary: 'Read the Facilité financing rules', 'x-scope': 'settings:read', responses: { '200': { description: 'Settings: { data: FinanceSettings }' } } },
        put: { summary: 'Update the Facilité financing rules (partial)', 'x-scope': 'settings:write', requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/FinanceSettings' } } } }, responses: { '200': { description: 'Saved: { data: FinanceSettings }' }, '400': { description: 'Validation error' } } },
      },
      '/api/v1/auth/verify': {
        post: { summary: 'Check a CRM user password. No audience: owner only (scope auth:verify). audience cash: owner, admin, courier or dealer (scope cash:auth). No session is created.', 'x-scope': 'auth:verify', requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['email', 'password'], properties: { email: { type: 'string' }, password: { type: 'string' } } } } } }, responses: { '200': { description: 'Verified: { userId, name, role, dealerId: null }' }, '401': { description: 'Invalid credentials (every failure, generic)' }, '429': { description: 'Rate limited' } } },
      },
      '/api/v1/quote': {
        get: {
          summary: 'Financed quote for a cash basket and a duration',
          'x-scope': 'products:read',
          parameters: [
            { name: 'cashCents', in: 'query', required: true, schema: { type: 'string', pattern: '^[0-9]{1,15}$' } },
            { name: 'months', in: 'query', required: true, schema: { type: 'integer', minimum: 1, maximum: 120 } },
          ],
          responses: { '200': { description: 'Quote: { data: { cashCents, totalCents, monthlyCents, months, marginPercent } } (money as centime strings). When an instalment table is set, also firstPaymentCents (equals monthlyCents) and installmentMultiplier (string); these two fields are optional and absent on the margin formula.' }, '400': { description: 'Validation error' } },
        },
      },
      '/api/v1/invoices': {
        get: { summary: 'List invoices', 'x-scope': 'invoices:read', parameters: pageParams, responses: ok('Invoices', '#/components/schemas/Page') },
      },
      '/api/v1/openapi.json': {
        get: { summary: 'This document', security: [], responses: { '200': { description: 'OpenAPI document' } } },
      },
      ...cashPaths(idParam, pageParams),
    },
  };
}
