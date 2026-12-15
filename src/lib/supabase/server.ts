import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';

import { storeConfig } from '@/config/store-config';
import { getServerEnv, tryGetServerEnv } from '@/lib/env';
import { isDemoMode } from '@/lib/demo/mode';

interface CookieToSet {
  name: string;
  value: string;
  options?: CookieOptions;
}

let adminClient: SupabaseClient | null = null;

/**
 * Service-role client. Bypasses RLS — server-side only.
 * Never import this module from a client component.
 */
export function getSupabaseAdmin(): SupabaseClient {
  if (adminClient) return adminClient;
  const env = getServerEnv();
  adminClient = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { 'X-Client-Info': `${storeConfig.slug}/server` } },
  });
  return adminClient;
}

/** Returns null when Supabase is not configured, letting pages render an empty state. */
export function tryGetSupabaseAdmin(): SupabaseClient | null {
  // In demo mode nothing should ever reach Supabase (the demo store answers).
  if (isDemoMode()) return null;

  const env = tryGetServerEnv();
  if (!env) return null;
  if (adminClient) return adminClient;
  adminClient = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { 'X-Client-Info': `${storeConfig.slug}/server` } },
  });
  return adminClient;
}

/**
 * Anonymous server client bound to the request cookies.
 * Used for public catalog reads so RLS policies are exercised.
 */
export function createSupabaseServerClient(): SupabaseClient {
  const env = getServerEnv();
  const cookieStore = cookies();

  return createServerClient(env.supabaseUrl, env.supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll().map(({ name, value }) => ({ name, value }));
      },
      setAll(cookiesToSet: CookieToSet[]) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Called from a Server Component render: cookies are read-only there.
          // Session cookies are written from Route Handlers instead.
        }
      },
    },
  });
}

/** Public catalog client: anon when configured, otherwise null. */
export function tryGetCatalogClient(): SupabaseClient | null {
  if (isDemoMode()) return null;

  const env = tryGetServerEnv();
  if (!env) return null;
  return createSupabaseServerClient();
}
