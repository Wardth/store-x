import { apiFailure, apiSuccess, parseJsonBody } from '@/lib/api-response';
import { AppError } from '@/lib/errors';
import { assertSameOrigin } from '@/lib/security';
import { requireSession } from '@/lib/session';
import { addressSchema } from '@/lib/validation';
import { createAddress, listAddresses } from '@/services/address.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Lists the buyer's shipping addresses. */
export async function GET() {
  try {
    const session = await requireSession();
    const addresses = await listAddresses(session.user.id);
    return apiSuccess(addresses);
  } catch (error) {
    return apiFailure(error);
  }
}

/** Creates a shipping address. */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const session = await requireSession();

    const parsed = addressSchema.safeParse(await parseJsonBody(request));
    if (!parsed.success) {
      throw new AppError('invalid_request', {
        messageKey: parsed.error.issues[0]?.message ?? 'errors.generic',
      });
    }

    const address = await createAddress(session.user.id, parsed.data);
    return apiSuccess(address);
  } catch (error) {
    return apiFailure(error);
  }
}
