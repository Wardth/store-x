import { requireOwner } from '@/lib/admin';
import { apiFailure, apiSuccess, parseJsonBody } from '@/lib/api-response';
import { AppError } from '@/lib/errors';
import {
  PRODUCT_IMAGE_MAX_BYTES,
  PRODUCT_IMAGE_MAX_COUNT,
  isAllowedProductImageType,
} from '@/lib/product-images';
import { assertSameOrigin } from '@/lib/security';
import {
  adminProductBundleSchema,
  adminProductCreateSchema,
  adminProductUpdateSchema,
} from '@/lib/validation';
import {
  createAdminProduct,
  createAdminProductBundle,
  listAdminProducts,
  updateAdminProduct,
  type AdminImageFile,
} from '@/services/admin.service';
import type { Product } from '@/types';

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

async function readBundleImages(form: FormData, key: string): Promise<AdminImageFile[]> {
  const files = form
    .getAll(key)
    .filter((entry): entry is File => typeof entry !== 'string' && entry.size > 0);

  if (files.length > PRODUCT_IMAGE_MAX_COUNT) {
    throw new AppError('invalid_request', {
      messageKey: 'admin.imageLimit',
      details: { count: String(PRODUCT_IMAGE_MAX_COUNT) },
    });
  }

  const images: AdminImageFile[] = [];
  for (const file of files) {
    if (file.size > PRODUCT_IMAGE_MAX_BYTES) {
      throw new AppError('invalid_request', { messageKey: 'admin.imageTooLarge' });
    }
    const contentType = (file.type || '').split(';')[0]?.trim().toLowerCase() ?? '';
    if (!isAllowedProductImageType(contentType)) {
      throw new AppError('invalid_request', { messageKey: 'admin.imageTypeInvalid' });
    }
    images.push({
      contentType,
      bytes: new Uint8Array(await file.arrayBuffer()),
      alt: null,
    });
  }
  return images;
}

/**
 * Multipart form: `payload` (JSON with main product + variants), `images`
 * (main photos) and `variantImages:<index>` (photos per variant). Everything is
 * saved as one bundle by createAdminProductBundle().
 */
async function createBundleFromRequest(request: Request): Promise<Product> {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    throw new AppError('invalid_request');
  }

  const payloadEntry = form.get('payload');
  if (typeof payloadEntry !== 'string' || payloadEntry.trim() === '') {
    throw new AppError('invalid_request');
  }

  let payload: unknown;
  try {
    payload = JSON.parse(payloadEntry);
  } catch {
    throw new AppError('invalid_request');
  }

  const parsed = adminProductBundleSchema.safeParse(payload);
  if (!parsed.success) {
    throw new AppError('invalid_request', {
      messageKey: parsed.error.issues[0]?.message ?? 'errors.generic',
    });
  }

  const productImages = await readBundleImages(form, 'images');
  const variantImages: AdminImageFile[][] = [];
  for (let index = 0; index < parsed.data.variants.length; index += 1) {
    variantImages.push(await readBundleImages(form, `variantImages:${index}`));
  }

  return createAdminProductBundle(parsed.data, { productImages, variantImages });
}

/**
 * Owner-only: creates a catalogue product (slug is generated from the name).
 * JSON creates the product only; multipart creates the product, its photos,
 * every variant and the variant photos in one request.
 */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    await requireOwner();

    const contentType = (request.headers.get('content-type') ?? '').toLowerCase();
    if (contentType.includes('multipart/form-data')) {
      const product = await createBundleFromRequest(request);
      return apiSuccess(product);
    }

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
