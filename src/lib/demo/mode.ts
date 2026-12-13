/**
 * Demo mode detection.
 *
 * Enabled when either:
 *   1. `DEMO_MODE=true` is set explicitly, or
 *   2. the app runs in development without Supabase credentials.
 *
 * It is NEVER enabled implicitly in production: a production deployment that
 * forgets its Supabase environment variables must fail loudly instead of
 * silently serving fake data. Production demo requires `DEMO_MODE=true`.
 *
 * This module intentionally has no imports so `src/lib/env.ts` can use it
 * without creating a cycle.
 */
export function isDemoMode(): boolean {
  const flag = (process.env.DEMO_MODE ?? '').trim().toLowerCase();

  if (flag === 'false') return false;
  if (flag === 'true') return true;

  if (process.env.NODE_ENV === 'production') return false;

  return !process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY;
}

/** The fixed OTP code accepted in demo mode, shown in the login modal. */
export const DEMO_OTP_CODE = '123456';
