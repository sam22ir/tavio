import { z } from 'zod';
import { getDb } from '@/core/db/client';
import { withTenant } from '@/core/db/tenant';
import { err, type AppError, type Result } from '@/core/result';
import { authenticateApiKey } from '@/modules/platform/service/api-keys';
import { authVerifyDeps, clientIp, runAuthVerify } from '@/modules/platform/service/auth-verify';
import { parseBearer, hasScope, type ApiScope } from '@/modules/platform/service/api-keys-crypto';
import { buildOpenApiDocument } from '@/modules/platform/service/openapi';
import {
  apiTenantArgs,
  categoryPatchBody,
  createCategoryRest,
  createLeadRest,
  createProductRest,
  getFinanceSettingsRest,
  getLeadRest,
  leadBody,
  listCategoriesRest,
  listContactsRest,
  listInvoicesRest,
  listProductsRest,
  pageQuery,
  patchCategoryRest,
  patchProductRest,
  productBody,
  productPatchBody,
  quoteQuery,
  quoteRest,
  saveFinanceSettingsRest,
} from '@/modules/platform/service/rest';
import { financeSettingsPatch } from '@/modules/credit_sales/service/finance';
import { cashModuleEnabled } from '@/modules/cash/service/shared';
import { dispatchCash, type CashReply } from '@/modules/cash/service/http';

export const dynamic = 'force-dynamic';

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH';
/** Path pattern: literal segments, and `:id` for a uuid path parameter. A null scope means the handler decides (auth/verify). */
type Route = { method: Method; path: string; scope: ApiScope | null };
const ROUTES: readonly Route[] = [
  { method: 'GET', path: 'contacts', scope: 'contacts:read' },
  { method: 'GET', path: 'products', scope: 'products:read' },
  { method: 'POST', path: 'products', scope: 'products:write' },
  { method: 'PUT', path: 'products/:id', scope: 'products:write' },
  { method: 'PATCH', path: 'products/:id', scope: 'products:write' },
  { method: 'GET', path: 'categories', scope: 'products:read' },
  { method: 'POST', path: 'categories', scope: 'products:write' },
  { method: 'PATCH', path: 'categories/:id', scope: 'products:write' },
  { method: 'POST', path: 'leads', scope: 'leads:write' },
  { method: 'GET', path: 'leads/:id', scope: 'leads:read' },
  { method: 'GET', path: 'invoices', scope: 'invoices:read' },
  { method: 'GET', path: 'finance-settings', scope: 'settings:read' },
  { method: 'PUT', path: 'finance-settings', scope: 'settings:write' },
  { method: 'GET', path: 'quote', scope: 'products:read' },
  // The handler checks auth:verify, or cash:auth when the body names audience "cash" (see runAuthVerify).
  { method: 'POST', path: 'auth/verify', scope: null },
  // Revora Cash (docs/cash-api-contract.md). All dispatched by the cash module.
  { method: 'GET', path: 'cash/dealers', scope: 'cash:read' },
  { method: 'GET', path: 'cash/couriers', scope: 'cash:read' },
  { method: 'GET', path: 'cash/balances', scope: 'cash:read' },
  { method: 'GET', path: 'cash/collections', scope: 'cash:read' },
  { method: 'GET', path: 'cash/collections/:id', scope: 'cash:read' },
  { method: 'POST', path: 'cash/collections', scope: 'cash:write' },
  { method: 'POST', path: 'cash/collections/:id/assign', scope: 'cash:write' },
  { method: 'POST', path: 'cash/collections/:id/collect', scope: 'cash:write' },
  { method: 'POST', path: 'cash/collections/:id/fail', scope: 'cash:write' },
  { method: 'POST', path: 'cash/collections/:id/cancel', scope: 'cash:write' },
  { method: 'POST', path: 'cash/collections/:id/receive', scope: 'cash:write' },
  { method: 'POST', path: 'cash/remittances', scope: 'cash:write' },
  { method: 'GET', path: 'cash/remittances', scope: 'cash:read' },
  { method: 'POST', path: 'cash/deposits', scope: 'cash:write' },
  { method: 'POST', path: 'cash/deposits/:id/reverse', scope: 'cash:write' },
  { method: 'GET', path: 'cash/deposits', scope: 'cash:read' },
  { method: 'POST', path: 'cash/payouts', scope: 'cash:write' },
  { method: 'POST', path: 'cash/payouts/:id/reverse', scope: 'cash:write' },
  { method: 'GET', path: 'cash/payouts', scope: 'cash:read' },
  { method: 'GET', path: 'cash/dealers/:id/statement', scope: 'cash:read' },
];

/** Matches a request path against the table. Returns the route and the uuid path parameter, if any. */
function matchRoute(method: string, segments: string[]): { route: Route; id: string | null } | null {
  for (const route of ROUTES) {
    if (route.method !== method) continue;
    const parts = route.path.split('/');
    if (parts.length !== segments.length) continue;
    let id: string | null = null;
    const ok = parts.every((part, i) => {
      if (part === ':id') {
        id = segments[i] ?? null;
        return true;
      }
      return part === segments[i];
    });
    if (ok) return { route, id };
  }
  return null;
}

/** Parses a JSON body with a schema. Returns VALIDATION with a fixed message on failure. */
function parseBody<T>(schema: z.ZodType<T>, raw: unknown, message: string): Result<T> {
  const parsed = schema.safeParse(raw);
  return parsed.success ? { ok: true, value: parsed.data } : err('VALIDATION', message);
}

function json(status: number, body: unknown): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function fail(error: AppError): Response {
  const status: Record<AppError['code'], number> = {
    VALIDATION: 400,
    UNAUTHENTICATED: 401,
    FORBIDDEN: 403,
    NOT_FOUND: 404,
    CONFLICT: 409,
    STATE: 409,
    EXCEEDS_BALANCE: 409,
    POSTED_IMMUTABLE: 409,
    MODULE_DISABLED: 403,
    INTERNAL: 500,
  };
  // Never echo internal messages for server errors.
  return json(status[error.code] ?? 500, {
    error: { code: error.code, message: error.code === 'INTERNAL' ? 'Internal error' : error.message },
  });
}

async function handle(request: Request, segments: string[]): Promise<Response> {
  const url = new URL(request.url);
  const route = segments.join('/');

  if (request.method === 'GET' && route === 'openapi.json') {
    return json(200, buildOpenApiDocument(url.origin));
  }

  const match = matchRoute(request.method, segments);
  if (!match) return json(404, { error: { code: 'NOT_FOUND', message: 'Unknown endpoint' } });
  const { route: spec, id } = match;

  const token = parseBearer(request.headers.get('authorization'));
  if (!token) return json(401, { error: { code: 'UNAUTHENTICATED', message: 'Missing or invalid API key' } });

  const db = getDb();
  const key = await authenticateApiKey(db, token);
  if (!key) return json(401, { error: { code: 'UNAUTHENTICATED', message: 'Missing or invalid API key' } });

  // Credential check: the handler picks the scope (auth:verify, or cash:auth for audience cash). A missing scope is the
  // generic 401 INVALID_CREDENTIALS, never a 403. No tenant context and no session.
  if (spec.method === 'POST' && spec.path === 'auth/verify') {
    const body = await request.json().catch(() => null);
    const outcome = await runAuthVerify(
      { companyId: key.companyId, body, ip: clientIp(request.headers), scopes: key.scopes },
      authVerifyDeps(db),
    );
    return json(outcome.status, outcome.body);
  }

  if (spec.scope !== null && !hasScope(key.scopes, spec.scope)) {
    return json(403, { error: { code: 'FORBIDDEN', message: `Key lacks scope ${spec.scope}` } });
  }
  if (id !== null && !z.uuid().safeParse(id).success) return fail({ code: 'NOT_FOUND', message: 'Unknown endpoint' });

  const args = await apiTenantArgs(db, key.companyId, key.scopes);
  if (!args.ok) return fail(args.error);

  const paged = spec.method === 'GET' && ['contacts', 'products', 'invoices'].includes(spec.path);
  const page = pageQuery.safeParse(Object.fromEntries(url.searchParams));
  if (paged && !page.success) return fail({ code: 'VALIDATION', message: 'invalid paging' });
  const pageArgs = page.success ? page.data : pageQuery.parse({});

  const raw = spec.method === 'GET' ? null : await request.json().catch(() => null);
  const pathKey = spec.path;

  const isCash = spec.path.startsWith('cash/');
  const result: Result<unknown> = await withTenant(args.value, async (ctx) => {
    if (isCash) {
      const enabled = await cashModuleEnabled(ctx);
      if (!enabled.ok) return enabled;
      return dispatchCash(ctx, { method: spec.method, path: spec.path, id, raw, query: url.searchParams });
    }
    switch (`${spec.method} ${pathKey}`) {
      case 'GET contacts':
        return listContactsRest(ctx, pageArgs);
      case 'GET products':
        return listProductsRest(ctx, pageArgs, { publishedOnly: url.searchParams.get('published') === '1' });
      case 'POST products': {
        const body = parseBody(productBody, raw, 'invalid product body');
        return body.ok ? createProductRest(ctx, body.value) : body;
      }
      case 'PUT products/:id':
      case 'PATCH products/:id': {
        const body = parseBody(productPatchBody, raw, 'invalid product body');
        return body.ok ? patchProductRest(ctx, id!, body.value) : body;
      }
      case 'GET categories':
        return listCategoriesRest(ctx);
      case 'POST categories':
        return createCategoryRest(ctx, raw);
      case 'PATCH categories/:id': {
        const body = parseBody(categoryPatchBody, raw, 'invalid category body');
        return body.ok ? patchCategoryRest(ctx, id!, body.value) : body;
      }
      case 'POST leads': {
        const body = parseBody(leadBody, raw, 'invalid lead body');
        return body.ok ? createLeadRest(ctx, body.value) : body;
      }
      case 'GET leads/:id':
        return getLeadRest(ctx, id!);
      case 'GET invoices':
        return listInvoicesRest(ctx, pageArgs);
      case 'GET finance-settings':
        return getFinanceSettingsRest(ctx);
      case 'PUT finance-settings': {
        const body = parseBody(financeSettingsPatch, raw, 'invalid finance settings');
        return body.ok ? saveFinanceSettingsRest(ctx, body.value) : body;
      }
      case 'GET quote': {
        const query = quoteQuery.safeParse(Object.fromEntries(url.searchParams));
        if (!query.success) return err('VALIDATION', 'cashCents must be integer centimes and months an integer');
        return quoteRest(ctx, query.data);
      }
      default:
        return err('NOT_FOUND', 'Unknown endpoint');
    }
  }).catch((e: unknown) => {
    console.error('api route failed', { name: e instanceof Error ? e.name : 'unknown' });
    return err('INTERNAL', 'Internal error');
  });

  if (!result.ok) return fail(result.error);
  if (isCash) {
    const reply = result.value as CashReply;
    return json(reply.status, reply.body);
  }
  if (spec.method === 'POST') return json(201, { data: result.value });
  if (paged) return json(200, { data: result.value, limit: pageArgs.limit, offset: pageArgs.offset });
  return json(200, { data: result.value });
}

type RouteContext = { params: Promise<{ path: string[] }> };

async function run(request: Request, context: RouteContext): Promise<Response> {
  try {
    const { path } = await context.params;
    return await handle(request, path);
  } catch (e) {
    console.error('api request failed', { name: e instanceof Error ? e.name : 'unknown' });
    return json(500, { error: { code: 'INTERNAL', message: 'Internal error' } });
  }
}

export function GET(request: Request, context: RouteContext): Promise<Response> {
  return run(request, context);
}

export function POST(request: Request, context: RouteContext): Promise<Response> {
  return run(request, context);
}

export function PUT(request: Request, context: RouteContext): Promise<Response> {
  return run(request, context);
}

export function PATCH(request: Request, context: RouteContext): Promise<Response> {
  return run(request, context);
}

