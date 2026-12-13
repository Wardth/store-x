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
import { promoCodeSchema } from '@/lib/validation';
import { getPromoMessageKey, quoteCart } from '@/services/promo.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Recalculates the cart totals for a promo code (server-authoritative). */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const session = await requireSession();

    const limit = checkRateLimit(`promo:${session.user.id}`, 20, 60 * 1000);
    if (!limit.allowed) return rateLimitedFailure(limit.retryAfterSeconds);

    const parsed = promoCodeSchema.safeParse(await parseJsonBody(request));
    if (!parsed.success) {
      throw new AppError('invalid_request', {
        messageKey: parsed.error.issues[0]?.message ?? 'errors.generic',
      });
    }

    const quote = await quoteCart(
      session.user.id,
      parsed.data.code,
      parsed.data.shippingVehicleId ?? null,
    );
    const messageKey = getPromoMessageKey(quote.promoMessage);

    return apiSuccess({
      quote,
      applied: quote.promoMessage === 'ok',
      messageKey,
    });
  } catch (error) {
    return apiFailure(error);
  }
}
