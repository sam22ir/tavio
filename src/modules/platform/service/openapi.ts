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
              description: 'Optional instalment table: one key per allowed duration (minMonths..maxMonths by stepMonths), value a decimal string 0.x (up to 12 decimals, in (0, 1]). Null uses the margin formula. Monthly = round half up(cash x multiplier) to whole DA; the first instalment is paid at signing.',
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
        post: { summary: 'Check a CRM user password (owner role only). No session is created.', 'x-scope': 'auth:verify', requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['email', 'password'], properties: { email: { type: 'string' }, password: { type: 'string' } } } } } }, responses: { '200': { description: 'Verified: { userId, name, role, dealerId: null }' }, '401': { description: 'Invalid credentials (every failure, generic)' }, '429': { description: 'Rate limited' } } },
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
    },
  };
}
