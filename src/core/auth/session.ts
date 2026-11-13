import { cache } from 'react';
import { headers } from 'next/headers';
import { getAuth } from '@/core/auth/server';
import { err, type Result } from '@/core/result';

export type SessionUser = { userId: string; email: string };

/** The signed-in user, or null. Memoised per request (layout, page and Suspense children share one lookup). */
export const getSession = cache(async (): Promise<SessionUser | null> => {
  const requestHeaders = await headers();
  const session = await getAuth().api.getSession({ headers: requestHeaders });
  if (!session) return null;
  return { userId: session.user.id, email: session.user.email };
});

export async function requireUser(): Promise<Result<SessionUser>> {
  const user = await getSession();
  if (!user) return err('UNAUTHENTICATED', 'no active session');
  return { ok: true, value: user };
}
