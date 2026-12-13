import { AppError } from '@/lib/errors';
import { isDemoMode } from '@/lib/demo/mode';
import {
  demoGetProfile,
  demoGetProfileStats,
  demoUpdateProfileName,
} from '@/lib/demo/store';
import { asRow } from '@/lib/rows';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import type { Profile } from '@/types';

export async function getProfile(profileId: string): Promise<Profile | null> {
  if (isDemoMode()) return demoGetProfile(profileId);

  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('profiles')
    .select('*')
    .eq('id', profileId)
    .maybeSingle();

  if (error) return null;
  return asRow<Profile>(data);
}

export async function updateProfileName(profileId: string, fullName: string): Promise<Profile> {
  if (isDemoMode()) return demoUpdateProfileName(profileId, fullName);

  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('profiles')
    .update({ full_name: fullName })
    .eq('id', profileId)
    .select('*')
    .single();

  if (error || !data) throw new AppError('server_config', { message: error?.message });
  return data as Profile;
}

export interface ProfileStats {
  orderCount: number;
  totalSpent: number;
}

export async function getProfileStats(profileId: string): Promise<ProfileStats> {
  if (isDemoMode()) return demoGetProfileStats(profileId);

  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('orders')
    .select('total, payment_status')
    .eq('profile_id', profileId);

  if (error) return { orderCount: 0, totalSpent: 0 };

  const rows = (data ?? []) as { total: number | string; payment_status: string }[];
  const totalSpent = rows
    .filter((row) => row.payment_status === 'paid')
    .reduce((sum, row) => sum + Number(row.total ?? 0), 0);

  return { orderCount: rows.length, totalSpent };
}
