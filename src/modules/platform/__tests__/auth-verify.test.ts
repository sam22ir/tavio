import { describe, expect, it, vi } from 'vitest';
import {
  AUTH_VERIFY_LIMITS,
  type AuthVerifyDeps,
  clientIp,
  emailRateKey,
  runAuthVerify,
} from '../service/auth-verify';

const COMPANY = '00000000-0000-4000-8000-000000000001';
const OWNER = { userId: '00000000-0000-4000-8000-0000000000aa', name: 'Samir', role: 'owner', dealerId: null, dealerActive: true, passwordHash: 'hash:right-password' };
const GENERIC_401 = { status: 401, body: { error: { code: 'INVALID_CREDENTIALS', message: 'Invalid credentials' } } };
const LEGACY = ['auth:verify'];
const CASH = ['cash:auth'];

/** Fake dependencies. Counters are per key, like the Postgres table. `member` is what findCredentialMember returns. */
function fakeDeps(opts: { member?: typeof OWNER | null | { role: string; dealerId?: string | null; dealerActive?: boolean }; countStart?: Record<string, number> } = {}) {
  const counts: Record<string, number> = { ...opts.countStart };
  const deps = {
    consumeRateLimit: vi.fn(async (key: string) => {
      counts[key] = (counts[key] ?? 0) + 1;
      return counts[key];
    }),
    findCredentialMember: vi.fn(async () => (opts.member === undefined ? OWNER : opts.member)),
    verifyPassword: vi.fn(async ({ hash, password }: { hash: string; password: string }) => hash === `hash:${password}`),
    dummyHash: vi.fn(async () => 'hash:dummy'),
  };
  return { deps: deps as typeof deps & AuthVerifyDeps };
}

const body = { email: 'Owner@Example.com ', password: 'right-password' };
const input = { companyId: COMPANY, body, ip: '203.0.113.7', scopes: LEGACY };
const cashInput = { ...input, body: { ...body, audience: 'cash' }, scopes: CASH };

describe('runAuthVerify', () => {
  it('audience cash: a key with only auth:verify is refused, even with the right password', async () => {
    const { deps } = fakeDeps();
    expect(await runAuthVerify({ ...cashInput, scopes: LEGACY }, deps)).toEqual(GENERIC_401);
    expect(deps.findCredentialMember).not.toHaveBeenCalled();
  });

  it('no audience: a key with only cash:auth is refused, even with the right password', async () => {
    const { deps } = fakeDeps();
    expect(await runAuthVerify({ ...input, scopes: CASH }, deps)).toEqual(GENERIC_401);
    expect(deps.findCredentialMember).not.toHaveBeenCalled();
  });

  it('a missing scope is refused before the email counter is charged', async () => {
    const { deps } = fakeDeps();
    await runAuthVerify({ ...input, scopes: [] }, deps);
    expect(deps.consumeRateLimit).toHaveBeenCalledTimes(1); // the IP only
  });

  it('audience cash: courier and dealer sign in with cash:auth, and the dealer carries its dealerId', async () => {
    const courier = fakeDeps({ member: { ...OWNER, role: 'courier' } });
    expect(await runAuthVerify(cashInput, courier.deps)).toEqual({
      status: 200,
      body: { userId: OWNER.userId, name: 'Samir', role: 'courier', dealerId: null },
    });
    const dealerId = '00000000-0000-4000-8000-000000000d01';
    const dealer = fakeDeps({ member: { ...OWNER, role: 'dealer', dealerId } });
    expect(await runAuthVerify(cashInput, dealer.deps)).toEqual({
      status: 200,
      body: { userId: OWNER.userId, name: 'Samir', role: 'dealer', dealerId },
    });
  });

  it('audience cash: owner and admin sign in; staff and manager do not', async () => {
    for (const role of ['owner', 'admin']) {
      const { deps } = fakeDeps({ member: { ...OWNER, role } });
      expect((await runAuthVerify(cashInput, deps)).status, role).toBe(200);
    }
    for (const role of ['staff', 'manager']) {
      const { deps } = fakeDeps({ member: { ...OWNER, role } });
      expect(await runAuthVerify(cashInput, deps), role).toEqual(GENERIC_401);
    }
  });

  it('courier and dealer cannot sign in without the cash audience', async () => {
    for (const role of ['courier', 'dealer']) {
      const { deps } = fakeDeps({ member: { ...OWNER, role, dealerId: '00000000-0000-4000-8000-000000000d01' } });
      expect(await runAuthVerify({ ...input, scopes: LEGACY }, deps), role).toEqual(GENERIC_401);
    }
  });

  it('audience cash: a dealer membership without a dealer is refused (fail closed)', async () => {
    const { deps } = fakeDeps({ member: { ...OWNER, role: 'dealer', dealerId: null } });
    expect(await runAuthVerify(cashInput, deps)).toEqual(GENERIC_401);
  });

  it('audience cash: an inactive dealer is refused, the same rule as the CRM session path', async () => {
    const dealerId = '00000000-0000-4000-8000-000000000d01';
    const { deps } = fakeDeps({ member: { ...OWNER, role: 'dealer', dealerId, dealerActive: false } });
    expect(await runAuthVerify(cashInput, deps)).toEqual(GENERIC_401);
  });

  it('an unknown audience value is the generic 401', async () => {
    const { deps } = fakeDeps();
    expect(await runAuthVerify({ ...cashInput, body: { ...body, audience: 'facilite' } }, deps)).toEqual(GENERIC_401);
  });

  it('returns 200 with the exact contract shape and dealerId null for the owner', async () => {
    const { deps } = fakeDeps();
    const out = await runAuthVerify(input, deps);
    expect(out).toEqual({
      status: 200,
      body: { userId: OWNER.userId, name: 'Samir', role: 'owner', dealerId: null },
    });
    expect(deps.findCredentialMember).toHaveBeenCalledWith(COMPANY, 'owner@example.com');
  });

  it('returns the generic 401 for a wrong password', async () => {
    const { deps } = fakeDeps();
    expect(await runAuthVerify({ ...input, body: { ...body, password: 'wrong' } }, deps)).toEqual(GENERIC_401);
  });

  it('returns the same 401 when no account matches, and still checks a password against the dummy hash', async () => {
    const { deps } = fakeDeps({ member: null });
    expect(await runAuthVerify(input, deps)).toEqual(GENERIC_401);
    expect(deps.dummyHash).toHaveBeenCalledTimes(1);
    expect(deps.verifyPassword).toHaveBeenCalledWith({ hash: 'hash:dummy', password: 'right-password' });
  });

  it('returns the same 401 for a valid password when the member is not an owner', async () => {
    const { deps } = fakeDeps({ member: { ...OWNER, role: 'staff' } });
    expect(await runAuthVerify(input, deps)).toEqual(GENERIC_401);
  });

  it('returns 401 for a malformed body without looking anything up', async () => {
    const bad = [null, 'x', {}, { email: 'not-an-email', password: 'p' }, { email: 'a@b.co', password: '' }, { email: 'a@b.co', password: 'x'.repeat(129) }];
    for (const value of bad) {
      const { deps } = fakeDeps();
      const out = await runAuthVerify({ ...input, body: value }, deps);
      expect(out.status, JSON.stringify(value)).toBe(401);
      expect(deps.findCredentialMember).not.toHaveBeenCalled();
    }
  });

  it('returns 429 once the email counter passes its limit, before any password check', async () => {
    const { deps } = fakeDeps({ countStart: { [emailRateKey('owner@example.com')]: AUTH_VERIFY_LIMITS.email } });
    const out = await runAuthVerify(input, deps);
    expect(out.status).toBe(429);
    expect(deps.findCredentialMember).not.toHaveBeenCalled();
    expect(deps.verifyPassword).not.toHaveBeenCalled();
  });

  it('returns 429 once the IP counter passes its limit, even for a malformed body', async () => {
    const { deps } = fakeDeps({ countStart: { 'ip:203.0.113.7': AUTH_VERIFY_LIMITS.ip } });
    const out = await runAuthVerify({ ...input, body: null }, deps);
    expect(out.status).toBe(429);
    expect(deps.verifyPassword).not.toHaveBeenCalled();
  });

  it('skips the IP counter when the address is unknown', async () => {
    const { deps } = fakeDeps();
    await runAuthVerify({ ...input, ip: null }, deps);
    expect(deps.consumeRateLimit).toHaveBeenCalledTimes(1);
    expect(deps.consumeRateLimit).toHaveBeenCalledWith(emailRateKey('owner@example.com'));
  });

  it('keys the email counter by a hash, not the address', () => {
    expect(emailRateKey('owner@example.com')).toMatch(/^email:[0-9a-f]{64}$/);
    expect(emailRateKey('owner@example.com')).not.toContain('owner');
  });
});

describe('clientIp', () => {
  it('prefers cf-connecting-ip, then the first X-Forwarded-For hop, else null', () => {
    expect(clientIp(new Headers({ 'cf-connecting-ip': '198.51.100.1', 'x-forwarded-for': '10.0.0.1' }))).toBe('198.51.100.1');
    expect(clientIp(new Headers({ 'x-forwarded-for': '10.0.0.2, 10.0.0.3' }))).toBe('10.0.0.2');
    expect(clientIp(new Headers())).toBeNull();
  });
});
