import { requireOwner } from '@/lib/admin';
import { apiFailure, apiSuccess, parseJsonBody } from '@/lib/api-response';
import { AppError } from '@/lib/errors';
import { assertSameOrigin } from '@/lib/security';
import {
  adminVariantCreateSchema,
  adminVariantDeleteSchema,
  adminVariantUpdateSchema,
} from '@/lib/validation';
import {
  createAdminVariant,
  deleteAdminVariant,
  updateAdminVariant,
} from '@/services/admin.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function firstIssue(error: { issues: { message: string }[] }): string {
  return error.issues[0]?.message ?? 'errors.generic';
}

/** Owner-only: adds a colour variant to a product. */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    await requireOwner();

    const parsed = adminVariantCreateSchema.safeParse(await parseJsonBody(request));
    if (!parsed.success) {
      throw new AppError('invalid_request', { messageKey: firstIssue(parsed.error) });
    }

    const variant = await createAdminVariant(parsed.data);
    return apiSuccess(variant);
  } catch (error) {
    return apiFailure(error);
  }
}

/** Owner-only: edits a colour variant (name, colour, SKU, price, stock, order, visibility). */
export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    await requireOwner();

    const parsed = adminVariantUpdateSchema.safeParse(await parseJsonBody(request));
    if (!parsed.success) {
      throw new AppError('invalid_request', { messageKey: firstIssue(parsed.error) });
    }

    const variant = await updateAdminVariant(parsed.data);
    return apiSuccess(variant);
  } catch (error) {
    return apiFailure(error);
  }
}

/** Owner-only: deletes a colour variant. */
export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    await requireOwner();

    const parsed = adminVariantDeleteSchema.safeParse(await parseJsonBody(request));
    if (!parsed.success) {
      throw new AppError('invalid_request', { messageKey: firstIssue(parsed.error) });
    }

    await deleteAdminVariant(parsed.data.variantId);
    return apiSuccess({ variantId: parsed.data.variantId });
  } catch (error) {
    return apiFailure(error);
  }
}
