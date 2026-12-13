import { apiFailure, apiSuccess } from '@/lib/api-response';
import { assertSameOrigin } from '@/lib/security';
import { requireSession } from '@/lib/session';
import { cancelOrder } from '@/services/order.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Cancels an unpaid order and restores its stock. */
export async function POST(request: Request, { params }: { params: { number: string } }) {
  try {
    assertSameOrigin(request);
    const session = await requireSession();

    const order = await cancelOrder(session.user.id, decodeURIComponent(params.number));
    return apiSuccess({
      orderNumber: order.order_number,
      status: order.status,
      paymentStatus: order.payment_status,
    });
  } catch (error) {
    return apiFailure(error);
  }
}
