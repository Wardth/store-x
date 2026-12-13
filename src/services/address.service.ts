import { AppError } from '@/lib/errors';
import { isDemoMode } from '@/lib/demo/mode';
import {
  demoCreateAddress,
  demoDeleteAddress,
  demoGetAddress,
  demoListAddresses,
  demoSetDefaultAddress,
  demoUpdateAddress,
} from '@/lib/demo/store';
import { asRow, asRows } from '@/lib/rows';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import type { Address } from '@/types';

export interface AddressPayload {
  label: string;
  recipientName: string;
  phone: string;
  province: string;
  city: string;
  district: string;
  postalCode: string;
  detail: string;
  isDefault?: boolean;
}

function toRow(profileId: string, payload: AddressPayload) {
  return {
    profile_id: profileId,
    label: payload.label,
    recipient_name: payload.recipientName,
    phone: payload.phone,
    province: payload.province,
    city: payload.city,
    district: payload.district,
    postal_code: payload.postalCode,
    detail: payload.detail,
    is_default: payload.isDefault ?? false,
  };
}

export async function listAddresses(profileId: string): Promise<Address[]> {
  if (isDemoMode()) return demoListAddresses(profileId);

  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('addresses')
    .select('*')
    .eq('profile_id', profileId)
    .order('is_default', { ascending: false })
    .order('created_at', { ascending: false });

  if (error) throw new AppError('server_config', { message: error.message });
  return asRows<Address>(data);
}

export async function getAddress(profileId: string, addressId: string): Promise<Address | null> {
  if (isDemoMode()) return demoGetAddress(profileId, addressId);

  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('addresses')
    .select('*')
    .eq('id', addressId)
    .eq('profile_id', profileId)
    .maybeSingle();

  if (error) return null;
  return asRow<Address>(data);
}

export async function createAddress(profileId: string, payload: AddressPayload): Promise<Address> {
  if (isDemoMode()) return demoCreateAddress(profileId, payload);

  const admin = getSupabaseAdmin();
  const existing = await listAddresses(profileId);
  const isFirst = existing.length === 0;
  const shouldBeDefault = isFirst || payload.isDefault === true;

  if (shouldBeDefault && !isFirst) {
    await admin
      .from('addresses')
      .update({ is_default: false })
      .eq('profile_id', profileId)
      .eq('is_default', true);
  }

  const { data, error } = await admin
    .from('addresses')
    .insert({ ...toRow(profileId, payload), is_default: shouldBeDefault })
    .select('*')
    .single();

  if (error || !data) {
    throw new AppError('server_config', { message: error?.message });
  }
  return data as Address;
}

export async function updateAddress(
  profileId: string,
  addressId: string,
  payload: Partial<AddressPayload>,
): Promise<Address> {
  if (isDemoMode()) return demoUpdateAddress(profileId, addressId, payload);

  const existing = await getAddress(profileId, addressId);
  if (!existing) throw new AppError('address_not_found');

  const admin = getSupabaseAdmin();
  const patch: Record<string, unknown> = {};

  if (payload.label !== undefined) patch.label = payload.label;
  if (payload.recipientName !== undefined) patch.recipient_name = payload.recipientName;
  if (payload.phone !== undefined) patch.phone = payload.phone;
  if (payload.province !== undefined) patch.province = payload.province;
  if (payload.city !== undefined) patch.city = payload.city;
  if (payload.district !== undefined) patch.district = payload.district;
  if (payload.postalCode !== undefined) patch.postal_code = payload.postalCode;
  if (payload.detail !== undefined) patch.detail = payload.detail;

  if (payload.isDefault === true) {
    await admin
      .from('addresses')
      .update({ is_default: false })
      .eq('profile_id', profileId)
      .eq('is_default', true);
    patch.is_default = true;
  }

  if (Object.keys(patch).length === 0) return existing;

  const { data, error } = await admin
    .from('addresses')
    .update(patch)
    .eq('id', addressId)
    .eq('profile_id', profileId)
    .select('*')
    .single();

  if (error || !data) {
    throw new AppError('server_config', { message: error?.message });
  }
  return data as Address;
}

export async function deleteAddress(profileId: string, addressId: string): Promise<void> {
  if (isDemoMode()) {
    demoDeleteAddress(profileId, addressId);
    return;
  }

  const admin = getSupabaseAdmin();
  const address = await getAddress(profileId, addressId);
  if (!address) throw new AppError('address_not_found');

  const { error } = await admin
    .from('addresses')
    .delete()
    .eq('id', addressId)
    .eq('profile_id', profileId);

  if (error) throw new AppError('server_config', { message: error.message });

  if (address.is_default) {
    const remaining = await listAddresses(profileId);
    const next = remaining[0];
    if (next) {
      await admin.from('addresses').update({ is_default: true }).eq('id', next.id);
    }
  }
}

export async function setDefaultAddress(profileId: string, addressId: string): Promise<void> {
  if (isDemoMode()) {
    demoSetDefaultAddress(profileId, addressId);
    return;
  }

  const address = await getAddress(profileId, addressId);
  if (!address) throw new AppError('address_not_found');

  const admin = getSupabaseAdmin();
  await admin
    .from('addresses')
    .update({ is_default: false })
    .eq('profile_id', profileId)
    .eq('is_default', true);

  const { error } = await admin
    .from('addresses')
    .update({ is_default: true })
    .eq('id', addressId)
    .eq('profile_id', profileId);

  if (error) throw new AppError('server_config', { message: error.message });
}
