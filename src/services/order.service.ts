import { storeConfig } from '@/config/store-config';
import { AppError } from '@/lib/errors';
import { isDemoMode } from '@/lib/demo/mode';
import {
  demoAttachSnapTransaction,
  demoCancelOrder,
  demoGetOrderById,
  demoGetOrderByNumber,
  demoGetOrderByNumberInternal,
  demoListAdminOrders,
  demoListOrders,
  demoPlaceOrder,
} from '@/lib/demo/store';
import { cancelMidtransTransaction } from '@/lib/midtrans';
import { asRow, asRows } from '@/lib/rows';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import { assertDeliverySelection } from '@/services/shipping.service';
import type { Order } from '@/types';

interface PlaceOrderRow {
  order_id: string;
  order_number: string;
  subtotal: number | string;
  discount_total: number | string;
  shipping_fee: number | string;
  total: number | string;
}

export interface PlaceOrderInput {
  profileId: string;
  addressId: string;
  promoCode?: string | null;
  notes?: string | null;
  shippingVehicleId?: string | null;
  deliveryDate?: string | null;
  deliveryTime?: string | null;
}

const PROMO_MESSAGE_KEYS: Record<string, string> = {
  promo_not_found: 'errors.promoNotFound',
  promo_expired: 'errors.promoExpired',
  promo_not_started: 'errors.promoNotStarted',
  promo_exhausted: 'errors.promoExhausted',
  promo_user_limit: 'errors.promoUserLimit',
  promo_min_transaction: 'errors.promoMinTransaction',
  promo_not_applicable: 'errors.promoNotApplicable',
};

/** Translates Postgres RAISE messages from `place_order` into API errors. */
function mapOrderError(message: string): AppError {
  const normalized = message.toLowerCase();

  if (normalized.includes('empty_cart')) return new AppError('empty_cart');
  if (normalized.includes('address_not_found')) return new AppError('address_not_found');
  if (normalized.includes('insufficient_stock') || normalized.includes('out_of_stock')) {
    return new AppError('insufficient_stock');
  }
  if (normalized.includes('product_unavailable') || normalized.includes('product_not_found')) {
    return new AppError('product_not_found');
  }
  if (normalized.includes('shipping_vehicle_unavailable') || normalized.includes('shipping_unavailable')) {
    return new AppError('invalid_request', { messageKey: 'errors.shippingUnavailable' });
  }
  if (normalized.includes('delivery_disabled')) {
    return new AppError('invalid_request', { messageKey: 'errors.deliveryDisabled' });
  }
  if (normalized.includes('delivery_time_required')) {
    return new AppError('invalid_request', { messageKey: 'errors.deliveryTimeRequired' });
  }
  if (normalized.includes('delivery_time_unavailable')) {
    return new AppError('invalid_request', { messageKey: 'errors.deliveryTimeUnavailable' });
  }

  if (normalized.includes('promo_')) {
    const key = normalized.match(/promo_[a-z_]+/)?.[0] ?? '';
    return new AppError('promo_invalid', {
      messageKey: PROMO_MESSAGE_KEYS[key] ?? 'errors.promoInvalid',
    });
  }

  return new AppError('checkout_failed', { message: message.slice(0, 300) });
}

export async function createOrder(input: PlaceOrderInput): Promise<Order> {
  if (isDemoMode()) {
    await assertDeliverySelection(input.deliveryDate, input.deliveryTime);
    return demoPlaceOrder(input);
  }

  const admin = getSupabaseAdmin();

  // `place_order` re-validates the delivery schedule inside the same transaction
  // (delivery_disabled / delivery_time_required / delivery_time_unavailable), so
  // no extra pre-flight queries run here: checkout stays a single RPC round-trip.

  const { data, error } = await admin.rpc('place_order', {
    p_profile_id: input.profileId,
    p_address_id: input.addressId,
    p_promo_code: input.promoCode ?? null,
    p_notes: input.notes ?? null,
    p_shipping_vehicle_id: input.shippingVehicleId ?? null,
    p_free_shipping_min: storeConfig.shipping.freeShippingMin,
    p_delivery_date: input.deliveryDate ?? null,
    p_delivery_time: input.deliveryTime ?? null,
  });

  if (error) {
    console.error('[order] place_order failed:', error.message);
    throw mapOrderError(error.message);
  }

  const row = asRow<PlaceOrderRow>(Array.isArray(data) ? data[0] : data);
  if (!row?.order_id) throw new AppError('checkout_failed');

  // The RPC clears the cart, so the read below is safe and fresh.
  const order = await getOrderById(row.order_id);
  if (!order) throw new AppError('checkout_failed');
  return order;
}

export async function getOrderById(orderId: string): Promise<Order | null> {
  if (isDemoMode()) return demoGetOrderById(orderId);

  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('orders')
    .select('*, order_items(*)')
    .eq('id', orderId)
    .maybeSingle();

  if (error) return null;
  return asRow<Order>(data);
}

export async function getOrderByNumber(
  profileId: string,
  orderNumber: string,
): Promise<Order | null> {
  if (isDemoMode()) return demoGetOrderByNumber(profileId, orderNumber);

  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('orders')
    .select('*, order_items(*)')
    .eq('order_number', orderNumber)
    .eq('profile_id', profileId)
    .maybeSingle();

  if (error) return null;
  return asRow<Order>(data);
}

/** Used by the payment webhook, which has no buyer session. */
export async function getOrderByNumberInternal(orderNumber: string): Promise<Order | null> {
  if (isDemoMode()) return demoGetOrderByNumberInternal(orderNumber);

  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('orders')
    .select('*, order_items(*)')
    .eq('order_number', orderNumber)
    .maybeSingle();

  if (error) return null;
  return asRow<Order>(data);
}

export interface OrderListResult {
  orders: Order[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export async function listOrders(
  profileId: string,
  page = 1,
  pageSize = storeConfig.pagination.ordersPageSize,
): Promise<OrderListResult> {
  if (isDemoMode()) return demoListOrders(profileId, page, pageSize);

  const admin = getSupabaseAdmin();
  const safePage = Math.max(1, page);
  const from = (safePage - 1) * pageSize;

  const { data, error, count } = await admin
    .from('orders')
    .select('*, order_items(*)', { count: 'exact' })
    .eq('profile_id', profileId)
    .order('created_at', { ascending: false })
    .range(from, from + pageSize - 1);

  if (error) throw new AppError('server_config', { message: error.message });

  const total = typeof count === 'number' ? count : 0;
  return {
    orders: asRows<Order>(data),
    total,
    page: safePage,
    pageSize,
    totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
  };
}

/** Owner panel: all orders from every buyer, newest first. */
export async function listAdminOrders(
  page = 1,
  pageSize = storeConfig.pagination.ordersPageSize,
): Promise<OrderListResult> {
  if (isDemoMode()) return demoListAdminOrders(page, pageSize);

  const admin = getSupabaseAdmin();
  const safePage = Math.max(1, page);
  const from = (safePage - 1) * pageSize;

  const { data, error, count } = await admin
    .from('orders')
    .select('*, order_items(*), profile:profiles(full_name, phone, email)', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, from + pageSize - 1);

  if (error) throw new AppError('server_config', { message: error.message });

  const total = typeof count === 'number' ? count : 0;
  return {
    orders: asRows<Order>(data),
    total,
    page: safePage,
    pageSize,
    totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
  };
}

export async function cancelOrder(profileId: string, orderNumber: string): Promise<Order> {
  if (isDemoMode()) return demoCancelOrder(profileId, orderNumber);

  const order = await getOrderByNumber(profileId, orderNumber);
  if (!order) throw new AppError('order_not_found');

  if (order.status !== 'pending_payment' || order.payment_status === 'paid') {
    throw new AppError('conflict', { messageKey: 'orders.cancelFailed' });
  }

  // Best-effort: stop Midtrans from accepting payment for the cancelled order.
  await cancelMidtransTransaction(order.order_number);

  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('orders')
    .update({
      status: 'cancelled',
      payment_status: order.payment_status === 'pending' ? 'failed' : order.payment_status,
      updated_at: new Date().toISOString(),
    })
    .eq('id', order.id)
    .eq('status', 'pending_payment')
    .select('*, order_items(*)')
    .maybeSingle();

  if (error || !data) {
    throw new AppError('conflict', { messageKey: 'orders.cancelFailed' });
  }

  // The stock-restore trigger fires on the cancelled status and returns units.
  return data as Order;
}

export async function attachSnapTransaction(
  orderId: string,
  token: string,
  redirectUrl: string,
): Promise<void> {
  if (isDemoMode()) {
    demoAttachSnapTransaction();
    return;
  }

  const admin = getSupabaseAdmin();
  await admin
    .from('orders')
    .update({ snap_token: token, snap_redirect_url: redirectUrl })
    .eq('id', orderId);
}
