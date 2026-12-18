import { requireOwner } from '@/lib/admin';
import { apiFailure, apiSuccess, parseJsonBody } from '@/lib/api-response';
import { AppError } from '@/lib/errors';
import {
  PRODUCT_IMAGE_MAX_BYTES,
  isAllowedProductImageType,
} from '@/lib/product-images';
import { assertSameOrigin } from '@/lib/security';
import {
  adminVariantImageDeleteSchema,
  adminVariantImageUpdateSchema,
  adminVariantImageUploadSchema,
} from '@/lib/validation';
import {
  addAdminVariantImage,
  removeAdminVariantImage,
  setPrimaryAdminVariantImage,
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

/** Owner-only: uploads a colour photo to Supabase Storage and records it. */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    await requireOwner();

    const form = await readMultipart(request);
    const variantIdEntry = form.get('variantId');
    if (typeof variantIdEntry !== 'string' || variantIdEntry.trim() === '') {
      throw new AppError('invalid_request', { messageKey: 'admin.variantNotFound' });
    }

    const parsed = adminVariantImageUploadSchema.safeParse({
      variantId: variantIdEntry,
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
    const images = await addAdminVariantImage({
      variantId: parsed.data.variantId,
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

/** Owner-only: promotes one photo to the colour cover. */
export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    await requireOwner();

    const parsed = adminVariantImageUpdateSchema.safeParse(await parseJsonBody(request));
    if (!parsed.success) {
      throw new AppError('invalid_request', {
        messageKey: parsed.error.issues[0]?.message ?? 'errors.generic',
      });
    }

    const images = await setPrimaryAdminVariantImage(
      parsed.data.variantId,
      parsed.data.imageId,
    );
    return apiSuccess({ images });
  } catch (error) {
    return apiFailure(error);
  }
}

/** Owner-only: removes a colour photo row and its Storage object. */
export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    await requireOwner();

    const parsed = adminVariantImageDeleteSchema.safeParse(await parseJsonBody(request));
    if (!parsed.success) {
      throw new AppError('invalid_request', {
        messageKey: parsed.error.issues[0]?.message ?? 'errors.generic',
      });
    }

    const images = await removeAdminVariantImage(
      parsed.data.variantId,
      parsed.data.imageId,
    );
    return apiSuccess({ images });
  } catch (error) {
    return apiFailure(error);
  }
}
