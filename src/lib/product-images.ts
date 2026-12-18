/**
 * Shared product-photo limits.
 *
 * These constants are imported by both the owner panel (client component) and
 * the upload route/service (server), so this module must stay free of
 * server-only imports.
 */
export const PRODUCT_IMAGE_BUCKET = 'products';
/** Owner rule: a main product and each variant carry at most 3 photos. */
export const PRODUCT_IMAGE_MAX_COUNT = 3;
export const PRODUCT_IMAGE_MAX_BYTES = 4 * 1024 * 1024;

export const PRODUCT_IMAGE_ALLOWED_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
] as const;

export type ProductImageContentType = (typeof PRODUCT_IMAGE_ALLOWED_TYPES)[number];

export function isAllowedProductImageType(value: string): value is ProductImageContentType {
  return (PRODUCT_IMAGE_ALLOWED_TYPES as readonly string[]).includes(value);
}

/** Storage object extension derived from the validated MIME type. */
export function productImageExtension(contentType: ProductImageContentType): string {
  switch (contentType) {
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    case 'image/avif':
      return 'avif';
    case 'image/jpeg':
    default:
      return 'jpg';
  }
}
