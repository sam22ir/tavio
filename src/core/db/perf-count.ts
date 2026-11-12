import type { Pool } from 'pg';

/**
 * Dev-only round-trip counter. Off unless PERF_COUNT=1. Each query that reaches the database (every pool.query and every statement of a
 * transaction) logs one line `[perf] #<n> <sql prefix>`
 * and bumps globalThis.__perfQueryCount, so a page's round trips are the delta around one request.
 */
const ENABLED = process.env.PERF_COUNT === '1';

interface PerfGlobal { __perfQueryCount?: number }

function record(first: unknown): void {
  const g = globalThis as PerfGlobal;
  const n = (g.__perfQueryCount ?? 0) + 1;
  g.__perfQueryCount = n;
  const text = typeof first === 'string' ? first : (first as { text?: string } | null)?.text ?? '';
  console.log(`[perf] #${n} ${text.replace(/\s+/g, ' ').slice(0, 90)}`);
}

/** Returns the pool untouched unless PERF_COUNT=1. Every client is wrapped once, when the pool creates it. */
export function countQueries(pool: Pool): Pool {
  if (!ENABLED) return pool;
  pool.on('connect', (client) => {
    const original = client.query.bind(client) as (...args: unknown[]) => unknown;
    (client as unknown as { query: unknown }).query = (...args: unknown[]) => {
      record(args[0]);
      return original(...args);
    };
  });
  return pool;
}
