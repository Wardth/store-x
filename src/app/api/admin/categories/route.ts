import { requireOwner } from '@/lib/admin';
import { apiFailure, apiSuccess, parseJsonBody } from '@/lib/api-response';
import { AppError } from '@/lib/errors';
import { assertSameOrigin } from '@/lib/security';
import { adminCategoryCreateSchema } from '@/lib/validation';
import { createAdminCategory } from '@/services/admin.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Owner-only: creates a category straight from the Tambah Produk form.
 * An existing category with the same name (any letter case) is returned as-is,
 * so the endpoint never creates duplicates.
 */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    await requireOwner();

    const parsed = adminCategoryCreateSchema.safeParse(await parseJsonBody(request));
    if (!parsed.success) {
      throw new AppError('invalid_request', {
        messageKey: parsed.error.issues[0]?.message ?? 'errors.generic',
      });
    }

    const category = await createAdminCategory(parsed.data);
    return apiSuccess(category);
  } catch (error) {
    return apiFailure(error);
  }
}
