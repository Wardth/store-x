import type { Product } from '@/types';

export function getPrimaryImage(product: Product): string | null {
  const images = product.product_images ?? [];
  if (images.length === 0) return null;

  const sorted = [...images].sort((a, b) => {
    if (a.is_primary !== b.is_primary) return a.is_primary ? -1 : 1;
    return a.sort_order - b.sort_order;
  });

  return sorted[0]?.url ?? null;
}

export function getProductImages(product: Product): { id: string; url: string; alt: string }[] {
  return [...(product.product_images ?? [])]
    .sort((a, b) => {
      if (a.is_primary !== b.is_primary) return a.is_primary ? -1 : 1;
      return a.sort_order - b.sort_order;
    })
    .map((image) => ({
      id: image.id,
      url: image.url,
      alt: image.alt ?? product.name_id,
    }));
}

export function isProductPurchasable(product: Product): boolean {
  return product.is_active && product.stock >= Math.max(1, product.min_order);
}

export function maxPurchasableQuantity(product: Product): number {
  return Math.max(0, product.stock);
}

export function isLowStock(product: Product): boolean {
  return product.stock > 0 && product.stock <= 10;
}
