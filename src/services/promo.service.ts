import { storeConfig } from '@/config/store-config';
import { isDemoMode } from '@/lib/demo/mode';
import { demoGetActivePromos, demoQuote } from '@/lib/demo/store';
import { tryGetCatalogClient, tryGetSupabaseAdmin } from '@/lib/supabase/server';
import { asRow, asRows } from '@/lib/rows';
import type { PromoCode, QuoteResult } from '@/types';

export const PROMO_MESSAGE_KEYS: Record<string, string> = {
  ok: 'toast.promoApplied',
  none: '',
  promo_not_found: 'errors.promoNotFound',
  promo_expired: 'errors.promoExpired',
  promo_not_started: 'errors.promoNotStarted',
  promo_exhausted: 'errors.promoExhausted',
  promo_user_limit: 'errors.promoUserLimit',
  promo_min_transaction: 'errors.promoMinTransaction',
  promo_not_applicable: 'errors.promoNotApplicable',
  promo_inactive: 'errors.promoNotFound',
};

const QUOTE_EMPTY: QuoteResult = {
  subtotal: 0,
  discountTotal: 0,
  shippingFee: 0,
  total: 0,
  promoCode: null,
  promoMessage: 'none',
  shippingVehicleId: null,
  shippingVehicleNameId: null,
  shippingVehicleNameEn: null,
};

interface QuoteRow {
  subtotal: number | string;
  discount_total: number | string;
  shipping_fee: number | string;
  total: number | string;
  promo_id: string | null;
  promo_code: string | null;
  promo_message: string | null;
  shipping_vehicle_id: string | null;
  shipping_vehicle_name_id: string | null;
  shipping_vehicle_name_en: string | null;
}

function toNumber(value: number | string | null): number {
  const parsed = typeof value === 'string' ? Number(value) : value;
  return typeof parsed === 'number' && Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Authoritative cart quote. Discount, shipping and totals are calculated inside
 * a Postgres function so the client can never influence them.
 */
export async function quoteCart(
  profileId: string,
  promoCode?: string | null,
  shippingVehicleId?: string | null,
): Promise<QuoteResult> {
  if (isDemoMode()) return demoQuote(profileId, promoCode, shippingVehicleId);

  const admin = tryGetSupabaseAdmin();
  if (!admin) return QUOTE_EMPTY;

  const { data, error } = await admin.rpc('quote_cart', {
    p_profile_id: profileId,
    p_promo_code: promoCode ?? null,
    p_shipping_vehicle_id: shippingVehicleId ?? null,
    p_free_shipping_min: storeConfig.shipping.freeShippingMin,
  });

  if (error) {
    console.error('[promo] quoteCart failed:', error.message);
    return QUOTE_EMPTY;
  }

  const row = asRow<QuoteRow>(Array.isArray(data) ? data[0] : data);
  if (!row) return QUOTE_EMPTY;

  return {
    subtotal: toNumber(row.subtotal),
    discountTotal: toNumber(row.discount_total),
    shippingFee: toNumber(row.shipping_fee),
    total: toNumber(row.total),
    promoCode: row.promo_code,
    promoMessage: row.promo_message ?? 'none',
    shippingVehicleId: row.shipping_vehicle_id,
    shippingVehicleNameId: row.shipping_vehicle_name_id,
    shippingVehicleNameEn: row.shipping_vehicle_name_en,
  };
}

export async function getActivePromos(limit = 6): Promise<PromoCode[]> {
  if (isDemoMode()) return demoGetActivePromos(limit);

  const client = tryGetCatalogClient();
  if (!client) return [];

  const nowIso = new Date().toISOString();
  const { data, error } = await client
    .from('promo_codes')
    .select('*')
    .eq('is_active', true)
    .lte('starts_at', nowIso)
    .gte('ends_at', nowIso)
    .order('ends_at', { ascending: true })
    .limit(limit);

  if (error) {
    console.error('[promo] getActivePromos failed:', error.message);
    return [];
  }
  return asRows<PromoCode>(data);
}

export function getPromoMessageKey(message: string): string | null {
  const key = PROMO_MESSAGE_KEYS[message];
  return key ? key : 'errors.promoInvalid';
}

export function describePromo(promo: PromoCode): {
  type: 'percentage' | 'fixed';
  value: number;
  maxDiscount: number | null;
} {
  return {
    type: promo.discount_type,
    value: promo.discount_value,
    maxDiscount: promo.max_discount,
  };
}
