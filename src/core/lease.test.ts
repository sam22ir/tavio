import { describe, expect, it } from 'vitest';
import { decideClaim, isLeaseExpired, LEASE_MS, leaseUntil } from './lease';

const NOW = new Date('2026-11-12T10:00:00Z');
const at = (ms: number) => new Date(NOW.getTime() + ms);
const opts = { ready: true, maxAttempts: 5 };

describe('lease', () => {
  it('leaseUntil adds the lease length, one default for both drains', () => {
    expect(leaseUntil(NOW).getTime() - NOW.getTime()).toBe(LEASE_MS);
    expect(leaseUntil(NOW, 1000)).toEqual(at(1000));
  });

  it('treats a never-leased row and a lease that ran out as free, a live lease as held', () => {
    expect(isLeaseExpired(null, NOW)).toBe(true);
    expect(isLeaseExpired(at(-1), NOW)).toBe(true);
    expect(isLeaseExpired(at(0), NOW)).toBe(true);
    expect(isLeaseExpired(at(1), NOW)).toBe(false);
  });
});

describe('decideClaim', () => {
  it('claims a due row nobody holds', () => {
    expect(decideClaim({ lockedUntil: null, attempts: 0 }, opts, NOW)).toBe('claim');
    expect(decideClaim({ lockedUntil: null, attempts: 4 }, opts, NOW)).toBe('claim');
  });

  it('skips a row that is not due yet (retry backoff)', () => {
    expect(decideClaim({ lockedUntil: null, attempts: 1 }, { ...opts, ready: false }, NOW)).toBe('skip');
  });

  it('skips a row whose lease is live', () => {
    expect(decideClaim({ lockedUntil: at(60_000), attempts: 1 }, opts, NOW)).toBe('skip');
  });

  it('reclaims a row whose lease expired while attempts remain', () => {
    expect(decideClaim({ lockedUntil: at(-60_000), attempts: 1 }, opts, NOW)).toBe('claim');
    expect(decideClaim({ lockedUntil: at(-60_000), attempts: 4 }, opts, NOW)).toBe('claim');
  });

  it('fails a row whose lease expired after the last allowed attempt instead of sending it again', () => {
    expect(decideClaim({ lockedUntil: at(-60_000), attempts: 5 }, opts, NOW)).toBe('exhausted');
  });
});
