import { apiFailure, apiSuccess, parseJsonBody } from '@/lib/api-response';
import { AppError } from '@/lib/errors';
import type { MidtransNotification } from '@/lib/midtrans';
import { checkRateLimit } from '@/lib/rate-limit';
import { getClientIp } from '@/lib/security';
import { rateLimitedFailure } from '@/lib/api-response';
import { handleMidtransNotification } from '@/services/payment.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const REQUIRED_FIELDS = ['order_id', 'status_code', 'gross_amount', 'signature_key'] as const;

/** Asserts that the notification payload has the fields we verify against. */
function toNotification(body: unknown): MidtransNotification {
  if (!body || typeof body !== 'object') throw new AppError('invalid_request');
  const raw = body as Record<string, unknown>;

  for (const field of REQUIRED_FIELDS) {
    if (typeof raw[field] !== 'string' || !raw[field]) {
      throw new AppError('invalid_request');
    }
  }

  if (typeof raw.transaction_status !== 'string') {
    throw new AppError('invalid_request');
  }

  return raw as unknown as MidtransNotification;
}

/**
 * Midtrans HTTP notification endpoint.
 * Configure it in the Midtrans dashboard as
 * `https://<domain>/api/payments/midtrans/webhook`.
 */
export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const limit = checkRateLimit(`midtrans:${ip}`, 120, 60 * 1000);
    if (!limit.allowed) return rateLimitedFailure(limit.retryAfterSeconds);

    const notification = toNotification(await parseJsonBody(request));
    const result = await handleMidtransNotification(notification);
    return apiSuccess({ received: true, ...result });
  } catch (error) {
    return apiFailure(error);
  }
}
