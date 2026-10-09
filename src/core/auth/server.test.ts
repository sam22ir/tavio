import { describe, expect, it, vi } from 'vitest';

// Each fake "request" gets its own DB object, mirroring the per-request Hyperdrive pool on Workers.
const requests: { select: () => string }[] = [];
let currentRequest = 0;

vi.mock('@/core/db/client', () => ({
  getDb: () => requests[currentRequest],
}));

describe('getAuth', () => {
  it('reuses one auth instance across requests but resolves a different DB per request', async () => {
    requests.push({ select: () => 'db-1' }, { select: () => 'db-2' });
    const { getAuth, lazyDb } = await import('./server');

    currentRequest = 0;
    const first = getAuth();
    const dbFirst = lazyDb();
    const firstResult = dbFirst.select();

    currentRequest = 1;
    const second = getAuth();
    const dbSecond = lazyDb();
    const secondResult = dbSecond.select();

    expect(second).toBe(first);
    expect(firstResult).toBe('db-1');
    expect(secondResult).toBe('db-2');
  });
});
