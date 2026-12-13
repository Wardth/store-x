import { z } from 'zod';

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
import { orderNumberSchema } from '@/lib/validation';
import { simulateDemoPayment } from '@/services/payment.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const demoCheckSchema = z.object({ orderNumber: orderNumberSchema });

/** Demo-only: the second status check marks the order paid. */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const session = await requireSession();

    const limit = checkRateLimit(`demo-payment:${session.user.id}`, 20, 60 * 1000);
    if (!limit.allowed) return rateLimitedFailure(limit.retryAfterSeconds);

    const parsed = demoCheckSchema.safeParse(await parseJsonBody(request));
    if (!parsed.success) {
      throw new AppError('invalid_request', {
        messageKey: parsed.error.issues[0]?.message ?? 'errors.generic',
      });
    }

    const result = await simulateDemoPayment(session.user.id, parsed.data.orderNumber);

    return apiSuccess({
      orderNumber: result.order.order_number,
      status: result.order.status,
      paymentStatus: result.order.payment_status,
      checks: result.checks,
      paid: result.paid,
    });
  } catch (error) {
    return apiFailure(error);
  }
}
