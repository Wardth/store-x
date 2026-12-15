import { tryGetServerEnv } from '@/lib/env';
import { AppError } from '@/lib/errors';
import { requireSession, type SessionContext } from '@/lib/session';
import type { SessionUser } from '@/types';

/**
 * Phone numbers listed in `ADMIN_PHONES` and (for DEMO_MODE only) email
 * addresses in `ADMIN_EMAILS` are promoted to the `owner` role when they sign
 * in. In DEMO_MODE an empty `ADMIN_PHONES` falls back to a dummy admin number
 * so the owner panel can be demoed without any configuration. Production owner
 * accounts are inserted manually into `public.profiles` with role `owner`; the
 * email pop-up never elevates a customer.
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

/**
 * Emails listed in `ADMIN_EMAILS` (lowercase) seed demo owners in DEMO_MODE.
 * Production owners come from `public.profiles` rows inserted manually.
 */
export function getAdminEmails(): string[] {
  return tryGetServerEnv()?.adminEmails ?? [];
}

export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const env = tryGetServerEnv();
  if (!env) return false;

  return env.adminEmails.includes(email.trim().toLowerCase());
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
