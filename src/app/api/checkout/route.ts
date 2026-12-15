import {
  apiFailure,
  apiSuccess,
  parseJsonBody,
  rateLimitedFailure,
} from '@/lib/api-response';
import { AppError } from '@/lib/errors';
import { checkRateLimit } from '@/lib/rate-limit';
import { assertSameOrigin } from '@/lib/security';
import { requireSession } from '@/lib/session';
import { checkoutSchema } from '@/lib/validation';
import { createOrder } from '@/services/order.service';
import { prepareSnapPayment } from '@/services/payment.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Places the order from the server-side cart and prepares the Snap payment. */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const session = await requireSession();

    const limit = checkRateLimit(`checkout:${session.user.id}`, 8, 60 * 1000);
    if (!limit.allowed) return rateLimitedFailure(limit.retryAfterSeconds);

    const parsed = checkoutSchema.safeParse(await parseJsonBody(request));
    if (!parsed.success) {
      throw new AppError('invalid_request', {
        messageKey: parsed.error.issues[0]?.message ?? 'errors.generic',
      });
    }

    const order = await createOrder({
      profileId: session.user.id,
      addressId: parsed.data.addressId,
      promoCode: parsed.data.promoCode ?? null,
      notes: parsed.data.notes ?? null,
      shippingVehicleId: parsed.data.shippingVehicleId ?? null,
      deliveryDate: parsed.data.deliveryDate ?? null,
      deliveryTime: parsed.data.deliveryTime ?? null,
    });

    // A Snap failure must not fail the checkout: the order exists and can be
    // retried from the payment page.
    let redirectUrl: string | null = order.snap_redirect_url ?? null;
    if (!redirectUrl) {
      try {
        const prepared = await prepareSnapPayment(order, {
          name: session.user.fullName,
          phone: session.user.phone ?? order.shipping_address.phone,
        });
        redirectUrl = prepared.snap_redirect_url ?? null;
      } catch (error) {
        console.error(
          '[checkout] snap preparation failed:',
          error instanceof Error ? error.message : error,
        );
      }
    }

    return apiSuccess({
      orderNumber: order.order_number,
      snapRedirectUrl: redirectUrl,
      total: order.total,
    });
  } catch (error) {
    return apiFailure(error);
  }
}
