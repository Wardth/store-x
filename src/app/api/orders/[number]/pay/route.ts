import { apiFailure, apiSuccess, rateLimitedFailure } from '@/lib/api-response';
import { AppError } from '@/lib/errors';
import { checkRateLimit } from '@/lib/rate-limit';
import { assertSameOrigin } from '@/lib/security';
import { requireSession } from '@/lib/session';
import { getOrderByNumber } from '@/services/order.service';
import { prepareSnapPayment } from '@/services/payment.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Creates (or returns the stored) Snap payment for an unpaid order. Used by the
 * payment page when checkout could not attach the token in time, so a slow
 * Midtrans callback never leaves the buyer without a way to pay.
 */
export async function POST(request: Request, { params }: { params: { number: string } }) {
  try {
    assertSameOrigin(request);
    const session = await requireSession();

    const limit = checkRateLimit(`pay:${session.user.id}`, 12, 60 * 1000);
    if (!limit.allowed) return rateLimitedFailure(limit.retryAfterSeconds);

    const order = await getOrderByNumber(session.user.id, decodeURIComponent(params.number));
    if (!order) throw new AppError('order_not_found');
    if (order.payment_status === 'paid') throw new AppError('already_paid');
    if (order.status !== 'pending_payment') {
      throw new AppError('conflict', { messageKey: 'payment.notPayable' });
    }

    const prepared = await prepareSnapPayment(order, {
      name: session.user.fullName,
      phone: session.user.phone ?? order.shipping_address.phone,
    });

    if (!prepared.snap_redirect_url) throw new AppError('payment_failed');

    return apiSuccess({
      orderNumber: prepared.order_number,
      snapRedirectUrl: prepared.snap_redirect_url,
    });
  } catch (error) {
    return apiFailure(error);
  }
}
