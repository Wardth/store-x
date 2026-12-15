import { z } from 'zod';

import { isDemoMode } from '@/lib/demo/mode';
import { normalizePhone } from '@/lib/phone';

/** Dummy owner account used by DEMO_MODE when `ADMIN_PHONES` is empty. */
export const DEMO_ADMIN_PHONE = '081200000001';

/** Parses `ADMIN_PHONES` (comma/space separated) into canonical 628xxx numbers. */
function parsePhoneList(raw: string | undefined): string[] {
  if (!raw) return [];
  const normalized = raw
    .split(/[\s,;]+/)
    .map((value) => normalizePhone(value))
    .filter((value): value is string => Boolean(value));
  return [...new Set(normalized)];
}

/** Parses `ADMIN_EMAILS` (comma/space separated) into lowercase addresses. */
function parseEmailList(raw: string | undefined): string[] {
  if (!raw) return [];
  const normalized = raw
    .split(/[\s,;]+/)
    .map((value) => value.trim().toLowerCase())
    .filter((value) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value));
  return [...new Set(normalized)];
}

/**
 * Treats an empty/whitespace-only variable as missing.
 * Without this, copying `.env.example` (which contains `MIDTRANS_SERVER_KEY=`)
 * would fail validation because `''` is present but invalid.
 */
const optional = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    schema,
  );

/**
 * Placeholders used only when `DEMO_MODE` is active. They are never valid for a
 * real Supabase project, so any accidental production use fails fast instead of
 * silently talking to a real backend.
 */
const DEMO_ENV_FALLBACKS = {
  supabaseUrl: 'http://127.0.0.1:54321',
  supabaseKey: 'demo_mode_placeholder_key_000000000000',
  authSecret: 'demo_mode_placeholder_auth_secret_0000000000',
};

const serverEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: optional(z.string().url('NEXT_PUBLIC_SUPABASE_URL must be a valid URL').optional()),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: optional(
    z.string().min(20, 'NEXT_PUBLIC_SUPABASE_ANON_KEY is missing').optional(),
  ),
  SUPABASE_SERVICE_ROLE_KEY: optional(
    z.string().min(20, 'SUPABASE_SERVICE_ROLE_KEY is missing').optional(),
  ),
  MIDTRANS_SERVER_KEY: optional(z.string().min(1).optional()),
  NEXT_PUBLIC_MIDTRANS_CLIENT_KEY: optional(z.string().min(1).optional()),
  MIDTRANS_IS_PRODUCTION: optional(
    z
      .enum(['true', 'false'])
      .optional()
      .transform((value) => value === 'true'),
  ),
  AUTH_SECRET: optional(
    z.string().min(32, 'AUTH_SECRET must be at least 32 characters').optional(),
  ),
  AUTH_SESSION_TTL_MINUTES: optional(
    z.coerce.number().int().min(5).max(24 * 60).default(90),
  ),
  AUTH_OTP_DEV_MODE: optional(z.enum(['true', 'false']).default('false')),
  AUTH_OTP_SMS_WEBHOOK_URL: optional(z.string().url().optional()),
  NEXT_PUBLIC_SITE_URL: optional(z.string().url().optional()),
  ADMIN_PHONES: optional(z.string().optional()),
  ADMIN_EMAILS: optional(z.string().optional()),
});

export type ServerEnv = {
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseServiceRoleKey: string;
  midtransServerKey: string | null;
  midtransClientKey: string | null;
  midtransIsProduction: boolean;
  authSecret: string;
  sessionTtlMinutes: number;
  otpDevMode: boolean;
  otpSmsWebhookUrl: string | null;
  siteUrl: string;
  demoMode: boolean;
  /** Normalised `628xxxxxxxxx` numbers that are promoted to `owner` at login. */
  adminPhones: string[];
  /** Lowercase emails used as demo owners only when DEMO_MODE is active. */
  adminEmails: string[];
};

let cachedEnv: ServerEnv | null = null;

/**
 * Reads and validates server-only environment variables.
 * Throws a descriptive error when the deployment is not configured yet.
 * Never import this module from a client component.
 */
export function getServerEnv(): ServerEnv {
  if (cachedEnv) return cachedEnv;

  const demo = isDemoMode();
  const parsed = serverEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Missing or invalid server environment variables: ${issues}`);
  }

  const data = parsed.data;

  const adminPhones = parsePhoneList(data.ADMIN_PHONES);
  if (adminPhones.length === 0 && demo) {
    const fallback = normalizePhone(DEMO_ADMIN_PHONE);
    if (fallback) adminPhones.push(fallback);
  }
  const adminEmails = parseEmailList(data.ADMIN_EMAILS);

  // Outside demo mode the backend credentials are mandatory: failing here is
  // safer than booting a storefront that cannot read or write anything.
  if (!demo) {
    const missing = [
      data.NEXT_PUBLIC_SUPABASE_URL ? null : 'NEXT_PUBLIC_SUPABASE_URL',
      data.NEXT_PUBLIC_SUPABASE_ANON_KEY ? null : 'NEXT_PUBLIC_SUPABASE_ANON_KEY',
      data.SUPABASE_SERVICE_ROLE_KEY ? null : 'SUPABASE_SERVICE_ROLE_KEY',
      data.AUTH_SECRET ? null : 'AUTH_SECRET',
    ].filter(Boolean);

    if (missing.length > 0) {
      throw new Error(`Missing or invalid server environment variables: ${missing.join(', ')}`);
    }
  }

  cachedEnv = {
    supabaseUrl: data.NEXT_PUBLIC_SUPABASE_URL ?? DEMO_ENV_FALLBACKS.supabaseUrl,
    supabaseAnonKey: data.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? DEMO_ENV_FALLBACKS.supabaseKey,
    supabaseServiceRoleKey: data.SUPABASE_SERVICE_ROLE_KEY ?? DEMO_ENV_FALLBACKS.supabaseKey,
    midtransServerKey: data.MIDTRANS_SERVER_KEY ?? null,
    midtransClientKey: data.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY ?? null,
    midtransIsProduction: data.MIDTRANS_IS_PRODUCTION ?? false,
    authSecret: data.AUTH_SECRET ?? DEMO_ENV_FALLBACKS.authSecret,
    sessionTtlMinutes: data.AUTH_SESSION_TTL_MINUTES,
    otpDevMode:
      demo || (data.AUTH_OTP_DEV_MODE === 'true' && process.env.NODE_ENV !== 'production'),
    otpSmsWebhookUrl: data.AUTH_OTP_SMS_WEBHOOK_URL || null,
    siteUrl: data.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000',
    demoMode: demo,
    adminPhones,
    adminEmails,
  };

  return cachedEnv;
}

/** Returns null instead of throwing, for resilient UI rendering. */
export function tryGetServerEnv(): ServerEnv | null {
  try {
    return getServerEnv();
  } catch {
    return null;
  }
}

/** True only when a real Supabase project is wired up (never in demo mode). */
export function isSupabaseConfigured(): boolean {
  if (isDemoMode()) return false;
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export function isMidtransConfigured(): boolean {
  return Boolean(process.env.MIDTRANS_SERVER_KEY && process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY);
}
