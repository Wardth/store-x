import { getServerEnv, isMidtransConfigured } from '@/lib/env';
import { AppError } from '@/lib/errors';
import { safeCompare, sha512Hex } from '@/lib/security';

const SNAP_SANDBOX_URL = 'https://app.sandbox.midtrans.com/snap/v1/transactions';
const SNAP_PRODUCTION_URL = 'https://app.midtrans.com/snap/v1/transactions';
const API_SANDBOX_URL = 'https://api.sandbox.midtrans.com/v2';
const API_PRODUCTION_URL = 'https://api.midtrans.com/v2';

export interface SnapItemDetail {
  id: string;
  name: string;
  price: number;
  quantity: number;
}

export interface SnapTransaction {
  token: string;
  redirect_url: string;
}

export interface SnapCustomer {
  name: string;
  phone: string;
}

function snapUrl(): string {
  return getServerEnv().midtransIsProduction ? SNAP_PRODUCTION_URL : SNAP_SANDBOX_URL;
}

function apiBaseUrl(): string {
  return getServerEnv().midtransIsProduction ? API_PRODUCTION_URL : API_SANDBOX_URL;
}

function authorizationHeader(): string {
  const serverKey = getServerEnv().midtransServerKey;
  if (!serverKey) throw new AppError('server_config');
  return `Basic ${Buffer.from(`${serverKey}:`).toString('base64')}`;
}

/**
 * Creates a Snap transaction. Returns null when Midtrans is not configured so
 * checkout can fall back to manual bank transfer.
 */
export async function createSnapTransaction(input: {
  orderNumber: string;
  total: number;
  items: SnapItemDetail[];
  customer: SnapCustomer;
  expiryMinutes?: number;
}): Promise<SnapTransaction | null> {
  if (!isMidtransConfigured()) return null;

  const env = getServerEnv();
  const payload = {
    transaction_details: {
      order_id: input.orderNumber,
      gross_amount: Math.round(input.total),
    },
    item_details: input.items,
    customer_details: {
      first_name: input.customer.name.slice(0, 50),
      phone: input.customer.phone,
    },
    expiry: {
      unit: 'minutes',
      duration: input.expiryMinutes ?? 24 * 60,
    },
    callbacks: {
      finish: `${env.siteUrl}/payment/${input.orderNumber}`,
    },
    credit_card: { secure: true },
  };

  let response: Response;
  try {
    response = await fetch(snapUrl(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: authorizationHeader(),
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
    });
  } catch (error) {
    console.error('[midtrans] snap request failed:', error instanceof Error ? error.message : error);
    throw new AppError('payment_failed');
  }

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    console.error('[midtrans] snap rejected:', response.status, detail.slice(0, 500));
    throw new AppError('payment_failed');
  }

  const data = (await response.json().catch(() => null)) as SnapTransaction | null;
  if (!data?.token || !data.redirect_url) {
    throw new AppError('payment_failed');
  }

  return { token: data.token, redirect_url: data.redirect_url };
}

/** Best-effort cancellation so a cancelled order cannot be paid afterwards. */
export async function cancelMidtransTransaction(orderNumber: string): Promise<void> {
  if (!isMidtransConfigured()) return;

  try {
    await fetch(`${apiBaseUrl()}/${encodeURIComponent(orderNumber)}/cancel`, {
      method: 'POST',
      headers: { Accept: 'application/json', Authorization: authorizationHeader() },
      signal: AbortSignal.timeout(10000),
    });
  } catch (error) {
    console.error('[midtrans] cancel failed:', error instanceof Error ? error.message : error);
  }
}

export type MidtransTransactionStatus =
  | 'capture'
  | 'settlement'
  | 'pending'
  | 'deny'
  | 'cancel'
  | 'expire'
  | 'failure'
  | 'refund'
  | 'partial_refund'
  | 'authorize';

export interface MidtransNotification {
  order_id: string;
  status_code: string;
  gross_amount: string;
  signature_key: string;
  transaction_status: MidtransTransactionStatus;
  fraud_status?: string;
  payment_type?: string;
  transaction_id?: string;
  status_message?: string;
}

/**
 * Midtrans signature: SHA512(order_id + status_code + gross_amount + server_key).
 * https://docs.midtrans.com/docs/https-notification-webhooks
 */
export function verifyMidtransSignature(notification: MidtransNotification): boolean {
  const serverKey = getServerEnv().midtransServerKey;
  if (!serverKey) return false;

  const raw = `${notification.order_id}${notification.status_code}${notification.gross_amount}${serverKey}`;
  return safeCompare(sha512Hex(raw), notification.signature_key.toLowerCase());
}
