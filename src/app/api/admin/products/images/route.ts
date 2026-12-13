import { requireOwner } from '@/lib/admin';
import { apiFailure, apiSuccess, parseJsonBody } from '@/lib/api-response';
import { AppError } from '@/lib/errors';
import {
  PRODUCT_IMAGE_MAX_BYTES,
  isAllowedProductImageType,
} from '@/lib/product-images';
import { assertSameOrigin } from '@/lib/security';
import {
  adminProductImageDeleteSchema,
  adminProductImageUpdateSchema,
  adminProductImageUploadSchema,
} from '@/lib/validation';
import {
  addAdminProductImage,
  removeAdminProductImage,
  setPrimaryAdminProductImage,
} from '@/services/admin.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function readMultipart(request: Request): Promise<FormData> {
  try {
    return await request.formData();
  } catch {
    throw new AppError('invalid_request');
  }
}

/** Owner-only: uploads a product photo to Supabase Storage and records it. */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    await requireOwner();

    const form = await readMultipart(request);
    const productIdEntry = form.get('productId');
    if (typeof productIdEntry !== 'string' || productIdEntry.trim() === '') {
      throw new AppError('invalid_request', { messageKey: 'errors.productNotFound' });
    }

    const parsed = adminProductImageUploadSchema.safeParse({
      productId: productIdEntry,
      isPrimary: form.get('isPrimary') === 'true',
    });
    if (!parsed.success) {
      throw new AppError('invalid_request', {
        messageKey: parsed.error.issues[0]?.message ?? 'errors.generic',
      });
    }

    const upload = form.get('file');
    if (!upload || typeof upload === 'string') {
      throw new AppError('invalid_request', { messageKey: 'admin.imageRequired' });
    }

    const file = upload as File;
    if (file.size === 0) {
      throw new AppError('invalid_request', { messageKey: 'admin.imageRequired' });
    }
    if (file.size > PRODUCT_IMAGE_MAX_BYTES) {
      throw new AppError('invalid_request', { messageKey: 'admin.imageTooLarge' });
    }

    const contentType = (file.type || '').split(';')[0]?.trim().toLowerCase() ?? '';
    if (!isAllowedProductImageType(contentType)) {
      throw new AppError('invalid_request', { messageKey: 'admin.imageTypeInvalid' });
    }

    const altEntry = form.get('alt');
    const images = await addAdminProductImage({
      productId: parsed.data.productId,
      contentType,
      bytes: new Uint8Array(await file.arrayBuffer()),
      alt: typeof altEntry === 'string' ? altEntry : null,
      isPrimary: parsed.data.isPrimary,
    });

    return apiSuccess({ images });
  } catch (error) {
    return apiFailure(error);
  }
}

/** Owner-only: promotes one photo to the storefront cover. */
export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    await requireOwner();

    const parsed = adminProductImageUpdateSchema.safeParse(await parseJsonBody(request));
    if (!parsed.success) {
      throw new AppError('invalid_request', {
        messageKey: parsed.error.issues[0]?.message ?? 'errors.generic',
      });
    }

    const images = await setPrimaryAdminProductImage(
      parsed.data.productId,
      parsed.data.imageId,
    );
    return apiSuccess({ images });
  } catch (error) {
    return apiFailure(error);
  }
}

/** Owner-only: removes a photo row and its Storage object. */
export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    await requireOwner();

    const parsed = adminProductImageDeleteSchema.safeParse(await parseJsonBody(request));
    if (!parsed.success) {
      throw new AppError('invalid_request', {
        messageKey: parsed.error.issues[0]?.message ?? 'errors.generic',
      });
    }

    const images = await removeAdminProductImage(
      parsed.data.productId,
      parsed.data.imageId,
    );
    return apiSuccess({ images });
  } catch (error) {
    return apiFailure(error);
  }
}
