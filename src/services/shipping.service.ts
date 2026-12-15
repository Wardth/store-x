import { AppError } from '@/lib/errors';
import {
  isDeliveryDateAllowed,
  isSlotTimePassed,
} from '@/lib/delivery';
import { isDemoMode } from '@/lib/demo/mode';
import {
  demoGetDeliverySettings,
  demoListDeliveryTimeSlots,
  demoListShippingVehicles,
} from '@/lib/demo/store';
import { asRow, asRows } from '@/lib/rows';
import { tryGetSupabaseAdmin } from '@/lib/supabase/server';
import type { DeliverySettings, DeliveryTimeSlot, ShippingVehicle } from '@/types';

const DEFAULT_DELIVERY_SETTINGS: DeliverySettings = {
  is_enabled: true,
  updated_at: new Date(0).toISOString(),
};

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

/** Global owner-managed delivery switch. Defaults to enabled when missing. */
export async function getDeliverySettings(): Promise<DeliverySettings> {
  if (isDemoMode()) return demoGetDeliverySettings();

  const admin = tryGetSupabaseAdmin();
  if (!admin) return DEFAULT_DELIVERY_SETTINGS;

  const { data, error } = await admin
    .from('delivery_settings')
    .select('is_enabled, updated_at')
    .eq('id', true)
    .maybeSingle();

  if (error) {
    console.error('[shipping] getDeliverySettings failed:', error.message);
    return DEFAULT_DELIVERY_SETTINGS;
  }

  return asRow<DeliverySettings>(data) ?? DEFAULT_DELIVERY_SETTINGS;
}

/** Active daily delivery hours sorted for checkout. */
export async function listActiveDeliveryTimeSlots(): Promise<DeliveryTimeSlot[]> {
  if (isDemoMode()) return demoListDeliveryTimeSlots(true);

  const admin = tryGetSupabaseAdmin();
  if (!admin) return [];

  const { data, error } = await admin
    .from('delivery_time_slots')
    .select('*')
    .eq('is_active', true)
    .order('sort_order', { ascending: true })
    .order('time_of_day', { ascending: true });

  if (error) {
    console.error('[shipping] listActiveDeliveryTimeSlots failed:', error.message);
    return [];
  }

  return asRows<DeliveryTimeSlot>(data);
}

/**
 * Server-side guard for the delivery choice submitted at checkout.
 * Rejects disabled delivery, missing slots, inactive slots and passed times.
 */
export async function assertDeliverySelection(
  deliveryDate: string | null | undefined,
  deliveryTime: string | null | undefined,
): Promise<void> {
  const settings = await getDeliverySettings();
  if (!settings.is_enabled) {
    throw new AppError('invalid_request', { messageKey: 'errors.deliveryDisabled' });
  }

  if (!deliveryDate || !deliveryTime) {
    throw new AppError('invalid_request', { messageKey: 'errors.deliveryTimeRequired' });
  }

  const slots = await listActiveDeliveryTimeSlots();
  const slot = slots.find((item) => item.time_of_day === deliveryTime);
  if (!slot) {
    throw new AppError('invalid_request', { messageKey: 'errors.deliveryTimeUnavailable' });
  }

  const now = new Date();
  if (
    !isDeliveryDateAllowed(deliveryDate, now) ||
    isSlotTimePassed(deliveryTime, deliveryDate, now)
  ) {
    throw new AppError('invalid_request', { messageKey: 'errors.deliveryTimeUnavailable' });
  }
}

