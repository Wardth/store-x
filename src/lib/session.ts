import { cookies } from 'next/headers';
import type { NextResponse } from 'next/server';

import { getServerEnv } from '@/lib/env';
import { isDemoMode } from '@/lib/demo/mode';
import {
  demoCreateSession,
  demoGetSession,
  demoRevokeAllSessions,
  demoRevokeSession,
  demoTouchSession,
} from '@/lib/demo/store';
import { AppError } from '@/lib/errors';
import { generateSessionToken, hmacHex } from '@/lib/security';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import type { Profile, SessionUser } from '@/types';

export const SESSION_COOKIE_NAME = 'bj_session';

interface SessionRow {
  id: string;
  profile_id: string;
  expires_at: string;
  revoked_at: string | null;
  profiles: Profile | Profile[] | null;
}

export interface SessionContext {
  sessionId: string;
  tokenHash: string;
  expiresAt: string;
  user: SessionUser;
}

function mapProfile(profile: Profile): SessionUser {
  return {
    id: profile.id,
    fullName: profile.full_name,
    phone: profile.phone ?? null,
    email: profile.email ?? null,
    role: profile.role,
  };
}

export function hashSessionToken(token: string): string {
  return hmacHex(`session:${token}`);
}

export function getSessionTtlSeconds(): number {
  return getServerEnv().sessionTtlMinutes * 60;
}

/** Creates a persisted session row and returns the opaque token for the cookie. */
export async function createSession(
  profileId: string,
  meta: { ip?: string; userAgent?: string },
): Promise<{ token: string; expiresAt: string; maxAgeSeconds: number }> {
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  const maxAgeSeconds = getSessionTtlSeconds();
  const expiresAt = new Date(Date.now() + maxAgeSeconds * 1000).toISOString();

  if (isDemoMode()) {
    demoCreateSession(profileId, tokenHash, expiresAt);
    return { token, expiresAt, maxAgeSeconds };
  }

  const admin = getSupabaseAdmin();

  const { error } = await admin.from('auth_sessions').insert({
    profile_id: profileId,
    token_hash: tokenHash,
    expires_at: expiresAt,
    ip: meta.ip ?? null,
    user_agent: meta.userAgent?.slice(0, 300) ?? null,
  });

  if (error) {
    throw new AppError('server_config', { message: error.message });
  }

  return { token, expiresAt, maxAgeSeconds };
}

export function setSessionCookie(
  response: NextResponse,
  token: string,
  maxAgeSeconds: number,
): void {
  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: token,
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: maxAgeSeconds,
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: '',
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

/** Resolves the current session from the HttpOnly cookie. Returns null when absent/invalid. */
export async function getSession(): Promise<SessionContext | null> {
  const token = cookies().get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const tokenHash = hashSessionToken(token);

  if (isDemoMode()) {
    const demoSession = demoGetSession(tokenHash);
    if (!demoSession) return null;

    return {
      sessionId: demoSession.sessionId,
      tokenHash: demoSession.tokenHash,
      expiresAt: demoSession.expiresAt,
      user: mapProfile(demoSession.profile),
    };
  }

  let admin;
  try {
    admin = getSupabaseAdmin();
  } catch {
    return null;
  }

  const { data, error } = await admin
    .from('auth_sessions')
    .select('id, profile_id, expires_at, revoked_at, profiles (id, full_name, phone, email, role)')
    .eq('token_hash', tokenHash)
    .maybeSingle<SessionRow>();

  if (error || !data) return null;
  if (data.revoked_at) return null;
  if (new Date(data.expires_at).getTime() <= Date.now()) return null;

  const profile = Array.isArray(data.profiles) ? data.profiles[0] : data.profiles;
  if (!profile) return null;

  return {
    sessionId: data.id,
    tokenHash,
    expiresAt: data.expires_at,
    user: mapProfile(profile),
  };
}

/** Requires a valid session or throws a 401 AppError. */
export async function requireSession(): Promise<SessionContext> {
  const session = await getSession();
  if (!session) throw new AppError('unauthorized');
  return session;
}

/** Sliding expiration: extends the session while the buyer is active. */
export async function touchSession(sessionId: string): Promise<string | null> {
  const maxAgeSeconds = getSessionTtlSeconds();
  const expiresAt = new Date(Date.now() + maxAgeSeconds * 1000).toISOString();

  if (isDemoMode()) return demoTouchSession(sessionId, expiresAt);

  const admin = getSupabaseAdmin();

  const { error } = await admin
    .from('auth_sessions')
    .update({ expires_at: expiresAt, last_seen_at: new Date().toISOString() })
    .eq('id', sessionId)
    .is('revoked_at', null);

  if (error) return null;
  return expiresAt;
}

export async function revokeCurrentSession(token: string): Promise<void> {
  const tokenHash = hashSessionToken(token);

  if (isDemoMode()) {
    demoRevokeSession(tokenHash);
    return;
  }

  try {
    const admin = getSupabaseAdmin();
    await admin
      .from('auth_sessions')
      .update({ revoked_at: new Date().toISOString() })
      .eq('token_hash', tokenHash);
  } catch {
    // Clearing the cookie is enough for the client even if the DB is unreachable.
  }
}

export async function revokeAllSessions(profileId: string): Promise<void> {
  if (isDemoMode()) {
    demoRevokeAllSessions(profileId);
    return;
  }

  const admin = getSupabaseAdmin();
  await admin
    .from('auth_sessions')
    .update({ revoked_at: new Date().toISOString() })
    .eq('profile_id', profileId)
    .is('revoked_at', null);
}
