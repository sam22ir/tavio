import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { GET, PATCH, POST, PUT } from '@/app/api/v1/[...path]/route';

// No API key is sent, so each call stops after the route table lookup: 404 means no route matched, 401 means it matched.
const ctx = (path: string[]) => ({ params: Promise.resolve({ path }) });
const req = (method: string, url: string) => new Request(url, { method });

describe('auth/verify in the route table (no database)', () => {
  it('matches POST auth/verify only', async () => {
    expect((await POST(req('POST', 'https://crm.test/api/v1/auth/verify'), ctx(['auth', 'verify']))).status).toBe(401);
    expect((await GET(req('GET', 'https://crm.test/api/v1/auth/verify'), ctx(['auth', 'verify']))).status).toBe(404);
  });
});

describe('route table matching (no database: stops before authentication succeeds)', () => {
  const id = randomUUID();
  it('matches PATCH products/:id and PUT finance-settings and GET leads/:id', async () => {
    expect((await PATCH(req('PATCH', `https://crm.test/api/v1/products/${id}`), ctx(['products', id]))).status).toBe(401);
    expect((await PUT(req('PUT', 'https://crm.test/api/v1/finance-settings'), ctx(['finance-settings']))).status).toBe(401);
    expect((await GET(req('GET', `https://crm.test/api/v1/leads/${id}`), ctx(['leads', id]))).status).toBe(401);
    expect((await GET(req('GET', 'https://crm.test/api/v1/quote?cashCents=1&months=12'), ctx(['quote']))).status).toBe(401);
  });
  it('does not match GET products/:id or unknown paths', async () => {
    expect((await GET(req('GET', `https://crm.test/api/v1/products/${id}`), ctx(['products', id]))).status).toBe(404);
    expect((await GET(req('GET', 'https://crm.test/api/v1/nope'), ctx(['nope']))).status).toBe(404);
  });
});
