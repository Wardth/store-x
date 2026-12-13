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
import { checkoutQuoteSchema } from '@/lib/validation';
import { quoteCart } from '@/services/promo.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Recalculates totals for the selected vehicle/promo without creating an order. */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const session = await requireSession();

    const limit = checkRateLimit(`quote:${session.user.id}`, 30, 60 * 1000);
    if (!limit.allowed) return rateLimitedFailure(limit.retryAfterSeconds);

    const parsed = checkoutQuoteSchema.safeParse(await parseJsonBody(request));
    if (!parsed.success) {
      throw new AppError('invalid_request', {
        messageKey: parsed.error.issues[0]?.message ?? 'errors.generic',
      });
    }

    const quote = await quoteCart(
      session.user.id,
      parsed.data.promoCode ?? null,
      parsed.data.shippingVehicleId ?? null,
    );

    return apiSuccess({ quote });
  } catch (error) {
    return apiFailure(error);
  }
}
