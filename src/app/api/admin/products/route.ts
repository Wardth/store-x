import { requireOwner } from '@/lib/admin';
import { apiFailure, apiSuccess, parseJsonBody } from '@/lib/api-response';
import { AppError } from '@/lib/errors';
import { assertSameOrigin } from '@/lib/security';
import { adminProductCreateSchema, adminProductUpdateSchema } from '@/lib/validation';
import {
  createAdminProduct,
  listAdminProducts,
  updateAdminProduct,
} from '@/services/admin.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Owner-only: lists the full catalogue (hidden products included). */
export async function GET(request: Request) {
  try {
    await requireOwner();
    const { searchParams } = new URL(request.url);
    const products = await listAdminProducts(searchParams.get('q') ?? undefined);
    return apiSuccess({ products });
  } catch (error) {
    return apiFailure(error);
  }
}

/** Owner-only: creates a catalogue product (slug is generated from the name). */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    await requireOwner();

    const parsed = adminProductCreateSchema.safeParse(await parseJsonBody(request));
    if (!parsed.success) {
      throw new AppError('invalid_request', {
        messageKey: parsed.error.issues[0]?.message ?? 'errors.generic',
      });
    }

    const product = await createAdminProduct(parsed.data);
    return apiSuccess(product);
  } catch (error) {
    return apiFailure(error);
  }
}

/** Owner-only: updates price, stock, minimum order and visibility. */
export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    await requireOwner();

    const parsed = adminProductUpdateSchema.safeParse(await parseJsonBody(request));
    if (!parsed.success) {
      throw new AppError('invalid_request', {
        messageKey: parsed.error.issues[0]?.message ?? 'errors.generic',
      });
    }

    const { productId, ...patch } = parsed.data;
    const product = await updateAdminProduct(productId, patch);
    return apiSuccess(product);
  } catch (error) {
    return apiFailure(error);
  }
}
