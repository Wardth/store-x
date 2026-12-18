import type { SupabaseClient, User } from '@supabase/supabase-js';

import { storeConfig } from '@/config/store-config';
import { isAdminEmail, isAdminPhone } from '@/lib/admin';
import { isDemoMode } from '@/lib/demo/mode';
import {
  demoLoginWithEmail,
  demoRequestOtp,
  demoSetProfileRole,
  demoVerifyOtp,
} from '@/lib/demo/store';
import { getServerEnv } from '@/lib/env';
import { AppError } from '@/lib/errors';
import { generateNumericCode, hmacHex, safeCompare } from '@/lib/security';
import { createSession } from '@/lib/session';
import { asCount, asRow } from '@/lib/rows';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import type { Profile, SessionUser } from '@/types';

interface OtpRow {
  id: string;
  phone: string;
  full_name: string;
  code_hash: string;
  attempts: number;
  expires_at: string;
  consumed_at: string | null;
  created_at: string;
}

function hashOtpCode(phone: string, code: string): string {
  return hmacHex(`otp:${phone}:${code}`);
}

function mapSessionUser(profile: Profile): SessionUser {
  return {
    id: profile.id,
    fullName: profile.full_name,
    phone: profile.phone ?? null,
    email: profile.email ?? null,
    role: profile.role,
  };
}

/**
 * Finds an existing Supabase Auth user by email. The Admin API has no
 * get-by-email endpoint, so paginate through listUsers (the store has a small
 * user base; this is only called when createUser reports a duplicate).
 */
async function findAuthUserByEmail(admin: SupabaseClient, email: string): Promise<User | null> {
  const perPage = 1000;

  for (let page = 1; page <= 20; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) throw new AppError('server_config', { message: error.message });

    const users = data?.users ?? [];
    const found = users.find((user) => user.email?.trim().toLowerCase() === email);
    if (found) return found;
    if (users.length < perPage) break;
  }

  return null;
}

/**
 * Case-insensitive profile lookup. The database enforces uniqueness on
 * `lower(email)` (0006), so legacy rows with mixed-case/whitespace emails are
 * still matched by the normalized email typed in the popup. LIKE wildcards in
 * the address (`_`, `%`) are escaped so they match literally.
 */
async function findProfileByEmail(
  admin: SupabaseClient,
  normalizedEmail: string,
): Promise<Profile | null> {
  const escaped = normalizedEmail.replace(/[\\%_]/g, '\\$&');
  const { data, error } = await admin
    .from('profiles')
    .select('*')
    .ilike('email', escaped)
    .limit(1)
    .maybeSingle();

  if (error) throw new AppError('server_config', { message: error.message });
  return asRow<Profile>(data);
}

/**
 * Creates the Supabase Auth account for an email sign-in. `email_confirm: true`
 * marks the address verified immediately, so GoTrue never sends a confirmation
 * code/email — matching the popup's passwordless, code-free flow.
 */
async function ensureAuthUser(
  admin: SupabaseClient,
  email: string,
  fullName: string,
): Promise<User> {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });

  if (!error && data.user) return data.user;

  const message = error?.message ?? 'unknown';
  const alreadyExists =
    error?.status === 422 ||
    error?.code === 'email_exists' ||
    /already|registered|exists/i.test(message);

  if (alreadyExists) {
    const existing = await findAuthUserByEmail(admin, email);
    if (existing) {
      if (fullName && existing.user_metadata?.full_name !== fullName) {
        try {
          await admin.auth.admin.updateUserById(existing.id, {
            user_metadata: { ...(existing.user_metadata ?? {}), full_name: fullName },
          });
        } catch {
          // Metadata refresh is best-effort; the profile keeps the display name.
        }
      }
      return existing;
    }
  }

  console.error('[auth] ensureAuthUser failed:', message);
  throw new AppError('server_config', { message });
}

async function dispatchOtpSms(phone: string, code: string): Promise<boolean> {
  const env = getServerEnv();
  if (!env.otpSmsWebhookUrl) return false;

  try {
    const response = await fetch(env.otpSmsWebhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        app: storeConfig.slug,
        phone,
        code,
        message: `Kode verifikasi ${storeConfig.name} Anda: ${code}. Berlaku ${Math.round(
          storeConfig.otp.ttlSeconds / 60,
        )} menit. Jangan bagikan kode ini.`,
      }),
      signal: AbortSignal.timeout(8000),
    });
    return response.ok;
  } catch (error) {
    console.error('[auth] OTP SMS webhook failed:', error instanceof Error ? error.message : error);
    return false;
  }
}

export interface RequestOtpResult {
  devCode: string | null;
  expiresInSeconds: number;
  resendCooldownSeconds: number;
}

/**
 * Issues an OTP for the given phone number.
 * Rate limits are enforced from the database so they survive cold starts.
 */
export async function requestOtp(
  fullName: string,
  phone: string,
): Promise<RequestOtpResult> {
  if (isDemoMode()) return demoRequestOtp(fullName, phone);

  const admin = getSupabaseAdmin();
  const now = Date.now();

  const { data: latest } = await admin
    .from('auth_otps')
    .select('created_at')
    .eq('phone', phone)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (latest?.created_at) {
    const elapsed = now - new Date(latest.created_at as string).getTime();
    const cooldownMs = storeConfig.otp.resendCooldownSeconds * 1000;
    if (elapsed < cooldownMs) {
      throw new AppError('rate_limited', {
        messageKey: 'errors.rateLimited',
        details: { retryAfterSeconds: String(Math.ceil((cooldownMs - elapsed) / 1000)) },
      });
    }
  }

  const hourAgo = new Date(now - 60 * 60 * 1000).toISOString();
  const { count } = await admin
    .from('auth_otps')
    .select('id', { count: 'exact', head: true })
    .eq('phone', phone)
    .gte('created_at', hourAgo);

  if (asCount(count) >= storeConfig.otp.maxRequestsPerHour) {
    throw new AppError('rate_limited', { messageKey: 'errors.rateLimited' });
  }

  // Only the newest OTP can be used.
  await admin
    .from('auth_otps')
    .update({ consumed_at: new Date().toISOString() })
    .eq('phone', phone)
    .is('consumed_at', null);

  const code = generateNumericCode(storeConfig.otp.length);
  const expiresAt = new Date(now + storeConfig.otp.ttlSeconds * 1000).toISOString();

  const { error } = await admin.from('auth_otps').insert({
    phone,
    full_name: fullName,
    code_hash: hashOtpCode(phone, code),
    expires_at: expiresAt,
  });

  if (error) throw new AppError('server_config', { message: error.message });

  const env = getServerEnv();
  const delivered = await dispatchOtpSms(phone, code);

  if (!delivered && !env.otpDevMode) {
    console.warn(
      '[auth] OTP SMS gateway is not configured. Set AUTH_OTP_SMS_WEBHOOK_URL or AUTH_OTP_DEV_MODE.',
    );
  }

  return {
    devCode: env.otpDevMode ? code : null,
    expiresInSeconds: storeConfig.otp.ttlSeconds,
    resendCooldownSeconds: storeConfig.otp.resendCooldownSeconds,
  };
}

export interface VerifyOtpResult {
  token: string;
  maxAgeSeconds: number;
  user: SessionUser;
}

export async function verifyOtp(
  phone: string,
  code: string,
  meta: { ip?: string; userAgent?: string },
): Promise<VerifyOtpResult> {
  if (isDemoMode()) {
    const demoProfile = demoVerifyOtp(phone, code);
    // Phone numbers listed in ADMIN_PHONES become store owners on sign-in.
    const profile =
      Boolean(demoProfile.phone) &&
      isAdminPhone(demoProfile.phone as string) &&
      demoProfile.role !== 'owner'
        ? demoSetProfileRole(demoProfile.id, 'owner')
        : demoProfile;
    const demoSession = await createSession(profile.id, meta);

    return {
      token: demoSession.token,
      maxAgeSeconds: demoSession.maxAgeSeconds,
      user: mapSessionUser(profile),
    };
  }

  const admin = getSupabaseAdmin();

  const { data } = await admin
    .from('auth_otps')
    .select('*')
    .eq('phone', phone)
    .is('consumed_at', null)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  const otp = asRow<OtpRow>(data);
  if (!otp) throw new AppError('invalid_otp');

  if (new Date(otp.expires_at).getTime() <= Date.now()) {
    throw new AppError('otp_expired');
  }

  if (otp.attempts >= storeConfig.otp.maxAttempts) {
    throw new AppError('otp_attempts');
  }

  if (!safeCompare(hashOtpCode(phone, code), otp.code_hash)) {
    const attempts = otp.attempts + 1;
    await admin.from('auth_otps').update({ attempts }).eq('id', otp.id);
    if (attempts >= storeConfig.otp.maxAttempts) throw new AppError('otp_attempts');
    throw new AppError('invalid_otp');
  }

  await admin
    .from('auth_otps')
    .update({ consumed_at: new Date().toISOString() })
    .eq('id', otp.id);

  const { data: existingProfile } = await admin
    .from('profiles')
    .select('*')
    .eq('phone', phone)
    .maybeSingle();

  let profile = asRow<Profile>(existingProfile);

  if (!profile) {
    const { data: created, error } = await admin
      .from('profiles')
      .insert({ full_name: otp.full_name, phone })
      .select('*')
      .single();

    if (error || !created) {
      throw new AppError('server_config', { message: error?.message });
    }
    profile = created as Profile;
  }

  // Phone numbers listed in ADMIN_PHONES become store owners on sign-in.
  if (profile.phone && isAdminPhone(profile.phone) && profile.role !== 'owner') {
    const { data: promoted } = await admin
      .from('profiles')
      .update({ role: 'owner' })
      .eq('id', profile.id)
      .select('*')
      .single();
    if (promoted) profile = promoted as Profile;
  }

  const session = await createSession(profile.id, meta);

  return {
    token: session.token,
    maxAgeSeconds: session.maxAgeSeconds,
    user: mapSessionUser(profile),
  };
}

export interface EmailLoginResult {
  token: string;
  maxAgeSeconds: number;
  user: SessionUser;
}

/**
 * Email auto-register / auto-login for the popup: name + email only, no
 * OTP/confirmation, one form for both cases.
 *
 * - Email not in `public.profiles` yet → register a new `customer`: the Supabase
 *   Auth account is created with `email_confirm: true` (no email is sent) and
 *   mirrored into `public.profiles` using the name typed in the popup. The name
 *   is mandatory for this branch and `profiles.id` (the customer ID) is taken
 *   from the new auth user so both tables share one ID.
 * - Email already registered (customer or owner) → auto login with that stored
 *   profile. No account is created, the stored display name is never overwritten
 *   by the name typed in the popup, and a legacy mixed-case email row is rewritten
 *   to its normalized lowercase form.
 *
 * Email is the unique identity: it is trimmed, lowercased and matched
 * case-insensitively against the `lower(email)` unique index (0006).
 *
 * Either way the session token is generated server-side, stored only as an HMAC
 * hash and sent as an HttpOnly, SameSite=Lax cookie with a sliding TTL, so the
 * session survives a page refresh and every protected route stays unchanged.
 *
 * Note: matching the email is the only verification step. Because there is no
 * password/OTP challenge, anyone who knows an owner email can sign in as that
 * address. Enable a real verification method (email/SMS OTP, password, or magic
 * link) before exposing sensitive owner data publicly.
 */
export async function loginWithEmail(
  fullName: string,
  email: string,
  meta: { ip?: string; userAgent?: string },
): Promise<EmailLoginResult> {
  const normalizedEmail = email.trim().toLowerCase();
  const typedName = fullName.trim();

  if (isDemoMode()) {
    // In DEMO_MODE there is no database to seed manually, so ADMIN_EMAILS acts
    // as the list of demo owner accounts.
    const profile = demoLoginWithEmail(typedName, normalizedEmail, isAdminEmail(normalizedEmail));
    const demoSession = await createSession(profile.id, meta);
    return {
      token: demoSession.token,
      maxAgeSeconds: demoSession.maxAgeSeconds,
      user: mapSessionUser(profile),
    };
  }

  const admin = getSupabaseAdmin();
  let profile = await findProfileByEmail(admin, normalizedEmail);

  if (profile) {
    // Email already registered → auto login. The stored profile (and its display
    // name) is used as-is; the name typed in the popup is intentionally ignored.
    if (profile.email && profile.email !== normalizedEmail) {
      // Legacy row saved before normalization: rewrite it to lowercase/trimmed.
      const { data: normalized } = await admin
        .from('profiles')
        .update({ email: normalizedEmail })
        .eq('id', profile.id)
        .select('*')
        .maybeSingle();
      if (normalized) profile = normalized as Profile;
    }

    // Backfill the Supabase Auth link for profiles inserted manually into the DB.
    if (!profile.auth_user_id) {
      try {
        const authUser = await ensureAuthUser(admin, normalizedEmail, profile.full_name);
        const { data: linked } = await admin
          .from('profiles')
          .update({ auth_user_id: authUser.id })
          .eq('id', profile.id)
          .select('*')
          .maybeSingle();
        if (linked) profile = linked as Profile;
      } catch (error) {
        console.error(
          '[auth] linking Supabase Auth user failed:',
          error instanceof Error ? error.message : error,
        );
      }
    }
  } else {
    // Email is new → auto register as customer. The name is mandatory here only.
    if (typedName.length < 2) {
      throw new AppError('invalid_request', { messageKey: 'validation.nameMin' });
    }

    const authUser = await ensureAuthUser(admin, normalizedEmail, typedName);
    const { data: created, error: insertError } = await admin
      .from('profiles')
      .insert({
        id: authUser.id,
        full_name: typedName,
        phone: null,
        email: normalizedEmail,
        auth_user_id: authUser.id,
        role: 'customer',
      })
      .select('*')
      .single();

    if (insertError) {
      if (insertError.code === '23505') {
        // Concurrent submit: another request registered this email first, so
        // fall back to auto-login with that stored profile.
        profile = await findProfileByEmail(admin, normalizedEmail);
      }
      if (!profile) {
        throw new AppError('server_config', { message: insertError.message });
      }
    } else {
      profile = created as Profile;
    }
  }

  if (!profile) throw new AppError('server_config');

  const session = await createSession(profile.id, meta);

  return {
    token: session.token,
    maxAgeSeconds: session.maxAgeSeconds,
    user: mapSessionUser(profile),
  };
}
