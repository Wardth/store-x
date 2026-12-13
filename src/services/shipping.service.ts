import { isDemoMode } from '@/lib/demo/mode';
import { demoListShippingVehicles } from '@/lib/demo/store';
import { asRows } from '@/lib/rows';
import { tryGetSupabaseAdmin } from '@/lib/supabase/server';
import type { ShippingVehicle } from '@/types';

/** Checkout options. Only active vehicles are offered to buyers. */
export async function listActiveShippingVehicles(): Promise<ShippingVehicle[]> {
  if (isDemoMode()) return demoListShippingVehicles(true);

  const admin = tryGetSupabaseAdmin();
  if (!admin) {
    console.error('[shipping] listActiveShippingVehicles skipped: Supabase is not configured.');
    return [];
  }

  const { data, error } = await admin
    .from('shipping_vehicles')
    .select('*')
    .eq('is_active', true)
    .order('sort_order', { ascending: true })
    .order('name_id', { ascending: true });

  if (error) {
    console.error('[shipping] listActiveShippingVehicles failed:', error.message);
    return [];
  }

  return asRows<ShippingVehicle>(data);
}
