import { tryGetServerEnv } from '@/lib/env';
import { AppError } from '@/lib/errors';
import { requireSession, type SessionContext } from '@/lib/session';
import type { SessionUser } from '@/types';

/**
 * Phone numbers listed in `ADMIN_PHONES` are promoted to the `owner` role when
 * they sign in. In DEMO_MODE an empty variable falls back to a dummy admin
 * number so the owner panel can be demoed without any configuration.
 *
 * Server-only module: never import it from a client component.
 */
export function getAdminPhones(): string[] {
  return tryGetServerEnv()?.adminPhones ?? [];
}

export function isAdminPhone(phone: string): boolean {
  const env = tryGetServerEnv();
  if (!env) return false;

  // `adminPhones` is already normalised to the 628xxxxxxxxx form.
  return env.adminPhones.includes(phone);
}

export function isOwner(user: SessionUser | null | undefined): boolean {
  return user?.role === 'owner';
}

/** Requires an authenticated session whose profile role is `owner`. */
export async function requireOwner(): Promise<SessionContext> {
  const session = await requireSession();
  if (!isOwner(session.user)) throw new AppError('forbidden');
  return session;
}
