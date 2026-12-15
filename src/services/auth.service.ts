import { storeConfig } from '@/config/store-config';
import { isAdminPhone } from '@/lib/admin';
import { isDemoMode } from '@/lib/demo/mode';
import { demoRequestOtp, demoSetProfileRole, demoVerifyOtp } from '@/lib/demo/store';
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
      isAdminPhone(demoProfile.phone) && demoProfile.role !== 'owner'
        ? demoSetProfileRole(demoProfile.id, 'owner')
        : demoProfile;
    const demoSession = await createSession(profile.id, meta);

    return {
      token: demoSession.token,
      maxAgeSeconds: demoSession.maxAgeSeconds,
      user: {
        id: profile.id,
        fullName: profile.full_name,
        phone: profile.phone,
        role: profile.role,
      },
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
  if (isAdminPhone(profile.phone) && profile.role !== 'owner') {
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
    user: {
      id: profile.id,
      fullName: profile.full_name,
      phone: profile.phone,
      role: profile.role,
    },
  };
}
