import { requireOwner } from '@/lib/admin';
import { apiFailure, apiSuccess, parseJsonBody } from '@/lib/api-response';
import { AppError } from '@/lib/errors';
import { assertSameOrigin } from '@/lib/security';
import { adminPromoCreateSchema, adminPromoUpdateSchema } from '@/lib/validation';
import { createAdminPromo, listAdminPromos, updateAdminPromo } from '@/services/admin.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Owner-only: every voucher, active or not. */
export async function GET() {
  try {
    await requireOwner();
    const promos = await listAdminPromos();
    return apiSuccess({ promos });
  } catch (error) {
    return apiFailure(error);
  }
}

/** Owner-only: creates a store-wide voucher. */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    await requireOwner();

    const parsed = adminPromoCreateSchema.safeParse(await parseJsonBody(request));
    if (!parsed.success) {
      throw new AppError('invalid_request', {
        messageKey: parsed.error.issues[0]?.message ?? 'errors.generic',
      });
    }

    const promo = await createAdminPromo(parsed.data);
    return apiSuccess(promo);
  } catch (error) {
    return apiFailure(error);
  }
}

/** Owner-only: edits a voucher or toggles its active flag. */
export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    await requireOwner();

    const parsed = adminPromoUpdateSchema.safeParse(await parseJsonBody(request));
    if (!parsed.success) {
      throw new AppError('invalid_request', {
        messageKey: parsed.error.issues[0]?.message ?? 'errors.generic',
      });
    }

    const { promoId, ...patch } = parsed.data;
    const promo = await updateAdminPromo(promoId, patch);
    return apiSuccess(promo);
  } catch (error) {
    return apiFailure(error);
  }
}
