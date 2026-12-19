import type { Product, ProductVariant } from '@/types';

export interface GalleryImage {
  id: string;
  url: string;
  alt: string;
}

/** Storefront gallery photo; `variantId` is null for the product's own photos. */
export interface GallerySlide extends GalleryImage {
  variantId: string | null;
}

function sortImages<T extends { is_primary: boolean; sort_order: number }>(images: T[]): T[] {
  return [...images].sort((a, b) => {
    if (a.is_primary !== b.is_primary) return a.is_primary ? -1 : 1;
    return a.sort_order - b.sort_order;
  });
}

export function getPrimaryImage(product: Product): string | null {
  const images = product.product_images ?? [];
  if (images.length === 0) return null;

  return sortImages(images)[0]?.url ?? null;
}

export function getProductImages(product: Product): GalleryImage[] {
  return sortImages(product.product_images ?? []).map((image) => ({
    id: image.id,
    url: image.url,
    alt: image.alt ?? product.name_id,
  }));
}

/** Active colour variants in owner-defined order. */
export function getActiveVariants(product: Product): ProductVariant[] {
  return [...(product.product_variants ?? [])]
    .filter((variant) => variant.is_active)
    .sort((a, b) => a.sort_order - b.sort_order || a.name_id.localeCompare(b.name_id));
}

/** Effective unit price: a variant without its own price inherits products.price. */
export function getVariantPrice(product: Product, variant?: ProductVariant | null): number {
  if (variant && variant.price !== null && variant.price !== undefined) return variant.price;
  return product.price;
}

/** Strike-through price: the variant's own compare price, else the product's. */
export function getVariantComparePrice(
  product: Product,
  variant?: ProductVariant | null,
): number | null {
  if (variant && variant.compare_price !== null && variant.compare_price !== undefined) {
    return variant.compare_price;
  }
  return product.compare_at_price ?? null;
}

/** Minimum purchase quantity: the variant's own rule, else the product's. */
export function getVariantMinOrder(product: Product, variant?: ProductVariant | null): number {
  const raw = variant?.min_order ?? product.min_order;
  return Math.max(1, raw);
}

export function getVariantDescription(variant?: ProductVariant | null): string | null {
  const description = variant?.description?.trim();
  return description ? description : null;
}

/** Cheapest active variant drives the catalogue card; simple products use their own price. */
export function getProductCardPricing(product: Product): {
  price: number;
  compareAtPrice: number | null;
  hasRange: boolean;
} {
  const variants = getActiveVariants(product);
  if (variants.length === 0) {
    return {
      price: product.price,
      compareAtPrice: product.compare_at_price ?? null,
      hasRange: false,
    };
  }

  const entries = variants.map((variant) => ({
    price: getVariantPrice(product, variant),
    compareAtPrice: getVariantComparePrice(product, variant),
  }));
  const lowest = entries.reduce((min, entry) => (entry.price < min.price ? entry : min), entries[0]);
  const prices = entries.map((entry) => entry.price);

  return {
    price: lowest.price,
    compareAtPrice: lowest.compareAtPrice,
    hasRange: Math.min(...prices) !== Math.max(...prices),
  };
}

export function getVariantImages(product: Product, variant: ProductVariant): GalleryImage[] {
  return sortImages(variant.variant_images ?? []).map((image) => ({
    id: image.id,
    url: image.url,
    alt: image.alt ?? variant.name_id ?? product.name_id,
  }));
}

/**
 * Storefront gallery: the product's own photos come first (the main product is
 * what buyers see first), followed by each active variant's photos. Swiping or
 * clicking a variant photo selects that variant.
 */
export function getGallerySlides(product: Product): GallerySlide[] {
  const mainPhotos = getProductImages(product).map((image) => ({
    ...image,
    variantId: null,
  }));
  const variantPhotos = getActiveVariants(product).flatMap((variant) =>
    getVariantImages(product, variant).map((image) => ({
      ...image,
      variantId: variant.id,
    })),
  );
  return [...mainPhotos, ...variantPhotos];
}

export function getVariantPrimaryImage(
  variant: ProductVariant | null | undefined,
): string | null {
  if (!variant) return null;
  return sortImages(variant.variant_images ?? [])[0]?.url ?? null;
}

/** Thumbnail for a cart/order line: variant photo first, then product photo. */
export function getLineImage(product: Product, variant?: ProductVariant | null): string | null {
  return getVariantPrimaryImage(variant) ?? getPrimaryImage(product);
}

export function isProductPurchasable(product: Product): boolean {
  return product.is_active && product.stock >= Math.max(1, product.min_order);
}

export function isVariantPurchasable(product: Product, variant: ProductVariant): boolean {
  const minOrder = getVariantMinOrder(product, variant);
  return (
    product.is_active &&
    variant.is_active &&
    variant.stock >= minOrder &&
    product.stock >= minOrder
  );
}

export function maxPurchasableQuantity(product: Product): number {
  return Math.max(0, product.stock);
}

/** Stock ceiling for a cart line: place_order() validates both stock pools. */
export function maxVariantQuantity(product: Product, variant?: ProductVariant | null): number {
  if (!variant) return Math.max(0, product.stock);
  return Math.max(0, Math.min(product.stock, variant.stock));
}

export function isLowStock(product: Product): boolean {
  return product.stock > 0 && product.stock <= 10;
}

export function isVariantLowStock(variant: ProductVariant): boolean {
  return variant.stock > 0 && variant.stock <= 10;
}
