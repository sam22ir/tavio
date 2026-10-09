import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { getDb } from '@/core/db/client';
import type { Db } from '@/core/db/types';
import { accounts, sessions, users, verifications } from '@/core/db/schema/auth';
import { emailConfigured, sendEmail } from '@/core/adapters/email';
import { resetPasswordEmail, verifyEmailEmail, type EmailLocale } from './emails';

/** Origins allowed to call auth endpoints: BETTER_AUTH_URL plus comma-separated BETTER_AUTH_TRUSTED_ORIGINS. */
function readTrustedOrigins(): string[] {
  const extra = (process.env.BETTER_AUTH_TRUSTED_ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean);
  const self = process.env.BETTER_AUTH_URL?.trim();
  return self ? [self, ...extra] : extra;
}

const LOCALES: readonly EmailLocale[] = ['fr', 'ar', 'en'];

/** Locale from the callbackURL (e.g. /ar/reset-password) that the client passed; falls back to fr. */
function localeFromUrl(url: string): EmailLocale {
  try {
    const callback = new URL(url).searchParams.get('callbackURL');
    const segment = callback ? callback.split('/')[1] : undefined;
    if (segment && LOCALES.includes(segment as EmailLocale)) return segment as EmailLocale;
  } catch {
    // Malformed URL: use the default.
  }
  return 'fr';
}

/**
 * A Db stand-in that forwards every property access to getDb() at call time, so each request uses its own
 * pool (per-request on Workers) while the auth instance itself is shared by the isolate.
 */
export function lazyDb(): Db {
  return new Proxy({} as Db, {
    get(_target, prop) {
      const db = getDb() as unknown as Record<PropertyKey, unknown>;
      const value = db[prop];
      return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(db) : value;
    },
  });
}

function createAuth() {
  const trustedOrigins = readTrustedOrigins();
  return betterAuth({
  secret: process.env.BETTER_AUTH_SECRET,
  trustedOrigins,
  database: drizzleAdapter(lazyDb(), {
    provider: 'pg',
    schema: { users, sessions, accounts, verifications },
  }),
  user: { modelName: 'users' },
  session: { modelName: 'sessions' },
  account: { modelName: 'accounts' },
  verification: { modelName: 'verifications' },
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    sendResetPassword: async ({ user, url, token }) => {
      const locale = localeFromUrl(url);
      const link = `${new URL(url).origin}/${locale}/reset-password?token=${encodeURIComponent(token)}`;
      await sendEmail({ to: user.email, ...resetPasswordEmail({ locale, url: link }) });
    },
  },
  emailVerification: {
    sendOnSignUp: emailConfigured(),
    sendVerificationEmail: async ({ user, url }) => {
      await sendEmail({ to: user.email, ...verifyEmailEmail({ locale: localeFromUrl(url), url }) });
    },
  },
  advanced: {
    database: {
      generateId: 'uuid',
    },
  },
  });
}

export type Auth = ReturnType<typeof createAuth>;

let instance: Auth | undefined;

/**
 * One auth instance per isolate. Its database adapter resolves the DB per operation via lazyDb(), so no I/O
 * object (pool or connection) is shared across requests. Creating it per request re-ran betterAuth's setup on
 * every request, which costs CPU on Workers.
 */
export function getAuth(): Auth {
  instance ??= createAuth();
  return instance;
}
