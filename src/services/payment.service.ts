import { AppError } from '@/lib/errors';
import { isDemoMode } from '@/lib/demo/mode';
import { demoSimulatePaymentCheck, type DemoPaymentCheckResult } from '@/lib/demo/store';
import { getServerEnv } from '@/lib/env';
import {
  createSnapTransaction,
  verifyMidtransSignature,
  type MidtransNotification,
  type SnapItemDetail,
} from '@/lib/midtrans';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import { attachSnapTransaction, getOrderByNumberInternal } from '@/services/order.service';
import type { Order, OrderStatus, PaymentStatus } from '@/types';

/**
 * Creates the Snap transaction for an order (idempotent).
 * Returns the (possibly updated) order; unchanged when Midtrans is disabled.
 */
export async function prepareSnapPayment(
  order: Order,
  customer: { name: string; phone: string },
): Promise<Order> {
  if (order.snap_token && order.snap_redirect_url) return order;
  if (order.payment_status === 'paid') throw new AppError('already_paid');

  // Demo mode has no Midtrans account: keep the manual-transfer fallback.
  if (isDemoMode()) return order;

  const items: SnapItemDetail[] = (order.order_items ?? []).map((item) => ({
    id: item.product_id ?? item.id,
    name: item.product_name.slice(0, 50),
    price: Math.round(item.unit_price),
    quantity: item.quantity,
  }));

  if (order.shipping_fee > 0) {
    items.push({
      id: 'shipping',
      name: 'Ongkos kirim',
      price: Math.round(order.shipping_fee),
      quantity: 1,
    });
  }

  if (order.discount_total > 0) {
    items.push({
      id: 'discount',
      name: order.promo_code ? `Diskon ${order.promo_code}` : 'Diskon',
      price: -Math.round(order.discount_total),
      quantity: 1,
    });
  }

  const transaction = await createSnapTransaction({
    orderNumber: order.order_number,
    total: order.total,
    items,
    customer,
  });

  if (!transaction) return order;

  await attachSnapTransaction(order.id, transaction.token, transaction.redirect_url);

  return {
    ...order,
    snap_token: transaction.token,
    snap_redirect_url: transaction.redirect_url,
  };
}

interface StatusMapping {
  status: OrderStatus;
  paymentStatus: PaymentStatus;
}

function mapNotificationStatus(notification: MidtransNotification): StatusMapping | null {
  const { transaction_status: transactionStatus, fraud_status: fraudStatus } = notification;

  if (fraudStatus === 'challenge') {
    return { status: 'pending_payment', paymentStatus: 'pending' };
  }

  switch (transactionStatus) {
    case 'capture':
    case 'settlement':
      return { status: 'paid', paymentStatus: 'paid' };
    case 'pending':
    case 'authorize':
      return { status: 'pending_payment', paymentStatus: 'pending' };
    case 'deny':
      return { status: 'cancelled', paymentStatus: 'failed' };
    case 'cancel':
      return { status: 'cancelled', paymentStatus: 'failed' };
    case 'expire':
      return { status: 'expired', paymentStatus: 'expired' };
    case 'failure':
      return { status: 'pending_payment', paymentStatus: 'failed' };
    case 'refund':
    case 'partial_refund':
      return { status: 'cancelled', paymentStatus: 'refunded' };
    default:
      return null;
  }
}

export interface NotificationResult {
  orderNumber: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
}

/**
 * Handles a Midtrans HTTP notification:
 * verifies the signature, checks the amount and applies the new status.
 */
export async function handleMidtransNotification(
  notification: MidtransNotification,
): Promise<NotificationResult> {
  const env = getServerEnv();
  if (!env.midtransServerKey) {
    throw new AppError('server_config');
  }

  if (!verifyMidtransSignature(notification)) {
    throw new AppError('forbidden', { messageKey: 'errors.forbidden' });
  }

  const mapping = mapNotificationStatus(notification);
  if (!mapping) {
    throw new AppError('invalid_request');
  }

  const order = await getOrderByNumberInternal(notification.order_id);
  if (!order) throw new AppError('order_not_found');

  // Never trust the callback amount: it must match the stored total.
  const notifiedAmount = Number(notification.gross_amount);
  if (!Number.isFinite(notifiedAmount) || Math.round(notifiedAmount) !== Math.round(order.total)) {
    console.error('[payment] amount mismatch for', order.order_number, notifiedAmount, order.total);
    throw new AppError('payment_failed', { messageKey: 'errors.paymentFailed' });
  }

  // Idempotency: a late duplicate must not regress a paid order.
  if (order.payment_status === 'paid') {
    return {
      orderNumber: order.order_number,
      status: order.status,
      paymentStatus: order.payment_status,
    };
  }

  const admin = getSupabaseAdmin();
  const patch: Record<string, unknown> = {
    status: mapping.status,
    payment_status: mapping.paymentStatus,
    payment_method: notification.payment_type ?? order.payment_method,
    updated_at: new Date().toISOString(),
  };

  if (mapping.paymentStatus === 'paid') {
    patch.paid_at = order.paid_at ?? new Date().toISOString();
  }

  const { error } = await admin.from('orders').update(patch).eq('id', order.id);
  if (error) {
    console.error('[payment] failed to update order:', error.message);
    throw new AppError('server_config', { message: error.message });
  }

  return {
    orderNumber: order.order_number,
    status: mapping.status,
    paymentStatus: mapping.paymentStatus,
  };
}

/**
 * Demo-only payment simulation. The first check stays pending, the second marks
 * the order paid so the owner panel has a realistic order to inspect.
 */
export async function simulateDemoPayment(
  profileId: string,
  orderNumber: string,
): Promise<DemoPaymentCheckResult> {
  if (!isDemoMode()) throw new AppError('forbidden');
  return demoSimulatePaymentCheck(profileId, orderNumber);
}
