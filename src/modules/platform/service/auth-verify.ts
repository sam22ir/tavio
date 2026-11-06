import { createHash } from 'node:crypto';
import { and, eq, isNotNull, sql } from 'drizzle-orm';
import { hashPassword, verifyPassword } from 'better-auth/crypto';
import { z } from 'zod';
import type { Db } from '@/core/db/types';
import { accounts, dealers, memberships, roles, users } from '@/core/db/schema';
import { authRateLimits } from '../schema';

/**
 * POST /api/v1/auth/verify: checks a CRM user's email and password for Facilité's admin login.
 * Contract: docs/marketplace-plan.md, "/auth/verify contract". Every credential failure is the same 401.
 */

export const AUTH_VERIFY_WINDOW_MS = 15 * 60 * 1000;
/** Per-email is above Facilité's own 5-attempt lockout, so users reach that lockout before a 429. */
export const AUTH_VERIFY_LIMITS = { email: 10, ip: 100 } as const;

export const INVALID_CREDENTIALS_BODY = {
  error: { code: 'INVALID_CREDENTIALS', message: 'Invalid credentials' },
} as const;

/** Lowercased, trimmed email and a password within better-auth's length bounds. Anything else is a credential failure. */
export const verifyBody = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  password: z.string().min(1).max(128),
  /** Absent = the Facilité owner login (scope auth:verify). "cash" = the Revora Cash sign-in (scope cash:auth). */
  audience: z.literal('cash').optional(),
});

/** Roles that may sign in, per audience. Without an audience only the owner may. */
export const AUTH_VERIFY_ROLES = {
  default: ['owner'],
  cash: ['owner', 'admin', 'courier', 'dealer'],
} as const;

export interface VerifiedUser {
  userId: string;
  name: string;
  role: string;
  /** Set only for role dealer. A dealer membership without a dealer, or with an inactive dealer, is refused (fail closed). */
  dealerId: string | null;
}

export interface AuthVerifyDeps {
  /** Counts one attempt under `key` in the current window and returns the count, including this attempt. */
  consumeRateLimit(key: string): Promise<number>;
  /** The credential account for `email` that is an active member of `companyId`, or null. */
  findCredentialMember(
    companyId: string,
    email: string,
  ): Promise<{ userId: string; name: string; role: string; dealerId: string | null; dealerActive: boolean; passwordHash: string } | null>;
  verifyPassword(args: { hash: string; password: string }): Promise<boolean>;
  /** A valid scrypt hash of a throwaway password, used when no account matches so both paths cost the same. */
  dummyHash(): Promise<string>;
}

export type AuthVerifyOutcome =
  | { status: 200; body: VerifiedUser }
  | { status: 401; body: typeof INVALID_CREDENTIALS_BODY }
  | { status: 429; body: { error: { code: 'RATE_LIMITED'; message: string } } };

/** Rate-limit key for an email. The address is hashed so the table holds no personal data. */
export function emailRateKey(email: string): string {
  return `email:${createHash('sha256').update(email, 'utf8').digest('hex')}`;
}

/** Client address: Cloudflare's header first, then the first X-Forwarded-For hop. Null when neither is present. */
export function clientIp(headers: Headers): string | null {
  const cf = headers.get('cf-connecting-ip')?.trim();
  if (cf) return cf;
  const forwarded = headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded ? forwarded : null;
}

const TOO_MANY = { error: { code: 'RATE_LIMITED' as const, message: 'Too many attempts, try again later' } };

/**
 * Runs one verify attempt. Rate limits are charged before any password check, so a rejected request costs no hashing.
 * The IP is charged first and also for malformed bodies; the email only once a well-formed email is present.
 * The key's scope is checked by audience after the IP charge: a missing scope is the generic 401, never a 403.
 */
export async function runAuthVerify(
  input: { companyId: string; body: unknown; ip: string | null; scopes: readonly string[] },
  deps: AuthVerifyDeps,
): Promise<AuthVerifyOutcome> {
  if (input.ip !== null) {
    const count = await deps.consumeRateLimit(`ip:${input.ip}`);
    if (count > AUTH_VERIFY_LIMITS.ip) return { status: 429, body: TOO_MANY };
  }

  const parsed = verifyBody.safeParse(input.body);
  if (!parsed.success) return { status: 401, body: INVALID_CREDENTIALS_BODY };
  const { email, password, audience } = parsed.data;

  const requiredScope = audience === 'cash' ? 'cash:auth' : 'auth:verify';
  if (!input.scopes.includes(requiredScope)) return { status: 401, body: INVALID_CREDENTIALS_BODY };

  const emailCount = await deps.consumeRateLimit(emailRateKey(email));
  if (emailCount > AUTH_VERIFY_LIMITS.email) return { status: 429, body: TOO_MANY };

  const candidate = await deps.findCredentialMember(input.companyId, email);
  const hash = candidate ? candidate.passwordHash : await deps.dummyHash();
  const matches = await deps.verifyPassword({ hash, password });

  // Role is checked after the password so the response time does not reveal who holds which role.
  const allowedRoles: readonly string[] = audience === 'cash' ? AUTH_VERIFY_ROLES.cash : AUTH_VERIFY_ROLES.default;
  if (!candidate || !matches || !allowedRoles.includes(candidate.role)) {
    return { status: 401, body: INVALID_CREDENTIALS_BODY };
  }
  if (candidate.role === 'dealer' && (candidate.dealerId === null || !candidate.dealerActive)) {
    return { status: 401, body: INVALID_CREDENTIALS_BODY };
  }

  return {
    status: 200,
    body: {
      userId: candidate.userId,
      name: candidate.name,
      role: candidate.role,
      dealerId: candidate.role === 'dealer' ? candidate.dealerId : null,
    },
  };
}

let dummy: Promise<string> | undefined;

/** Production dependencies. Reads and writes use the plain database handle: no session row, no sign-in call. */
export function authVerifyDeps(db: Db): AuthVerifyDeps {
  return {
    async consumeRateLimit(key) {
      const cutoff = new Date(Date.now() - AUTH_VERIFY_WINDOW_MS);
      const [row] = await db
        .insert(authRateLimits)
        .values({ key, windowStart: new Date(), count: 1 })
        .onConflictDoUpdate({
          target: authRateLimits.key,
          set: {
            windowStart: sql`case when ${authRateLimits.windowStart} < ${cutoff} then now() else ${authRateLimits.windowStart} end`,
            count: sql`case when ${authRateLimits.windowStart} < ${cutoff} then 1 else ${authRateLimits.count} + 1 end`,
          },
        })
        .returning({ count: authRateLimits.count });
      return row?.count ?? 1;
    },
    async findCredentialMember(companyId, email) {
      const [row] = await db
        .select({
          userId: users.id,
          name: users.name,
          role: roles.key,
          dealerId: memberships.dealerId,
          dealerActive: dealers.active,
          passwordHash: accounts.password,
        })
        .from(users)
        .innerJoin(accounts, and(eq(accounts.userId, users.id), eq(accounts.providerId, 'credential')))
        .innerJoin(memberships, and(eq(memberships.userId, users.id), eq(memberships.companyId, companyId), eq(memberships.status, 'active')))
        .innerJoin(roles, eq(roles.id, memberships.roleId))
        .leftJoin(dealers, and(eq(dealers.id, memberships.dealerId), eq(dealers.companyId, companyId)))
        .where(and(sql`lower(${users.email}) = ${email}`, isNotNull(accounts.password)))
        .limit(1);
      if (!row || row.passwordHash === null) return null;
      return {
        userId: row.userId,
        name: row.name,
        role: row.role,
        dealerId: row.dealerId,
        dealerActive: row.dealerActive === true,
        passwordHash: row.passwordHash,
      };
    },
    verifyPassword: ({ hash, password }) => verifyPassword({ hash, password }),
    dummyHash() {
      dummy ??= hashPassword('timing-equalizer-not-a-real-password');
      return dummy;
    },
  };
}
