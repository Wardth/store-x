/**
 * Shared draft shape + validation for the owner variant forms (create product
 * page and product management page). Owner forms are Indonesian-only, so
 * `nameEn` mirrors `nameId` and is sent explicitly by the services.
 */
import type { ProductVariant } from '@/types';

type Translate = (key: string, options?: Record<string, unknown>) => string;

export interface VariantFormDraft {
  nameId: string;
  sku: string;
  description: string;
  price: string;
  comparePrice: string;
  stock: string;
  minOrder: string;
  colorHex: string;
  isActive: boolean;
}

export const NO_COLOR = '';

export function emptyVariantDraft(): VariantFormDraft {
  return {
    nameId: '',
    sku: '',
    description: '',
    price: '',
    comparePrice: '',
    stock: '0',
    minOrder: '1',
    colorHex: NO_COLOR,
    isActive: true,
  };
}

export function variantDraftFrom(variant: ProductVariant): VariantFormDraft {
  return {
    nameId: variant.name_id,
    sku: variant.sku,
    description: variant.description ?? '',
    price: variant.price === null || variant.price === undefined ? '' : String(variant.price),
    comparePrice:
      variant.compare_price === null || variant.compare_price === undefined
        ? ''
        : String(variant.compare_price),
    stock: String(variant.stock),
    minOrder: String(variant.min_order ?? 1),
    colorHex: variant.color_hex ?? NO_COLOR,
    isActive: variant.is_active,
  };
}

/** Returns an i18n key describing the first problem, or null when valid. */
export function validateVariantDraft(
  draft: VariantFormDraft,
  t: Translate,
  options: { requirePrice?: boolean } = {},
): string | null {
  if (draft.nameId.trim() === '') return t('validation.variantNameRequired');
  if (draft.nameId.trim().length > 40) return t('validation.variantNameMax');

  if (draft.sku.trim() !== '' && !/^[A-Z0-9._-]{2,40}$/.test(draft.sku.trim().toUpperCase())) {
    return t('validation.skuInvalid');
  }

  if (draft.description.length > 2000) return t('validation.descriptionMax2000');

  const priceRequired = options.requirePrice !== false;
  if (draft.price.trim() === '') {
    if (priceRequired) return t('admin.variantPriceRequired');
  } else {
    const price = Number(draft.price);
    if (!Number.isInteger(price) || price < 0) return t('validation.priceInvalid');
  }

  if (draft.comparePrice.trim() !== '') {
    const comparePrice = Number(draft.comparePrice);
    if (!Number.isInteger(comparePrice) || comparePrice < 0) return t('validation.priceInvalid');
    const price = draft.price.trim() === '' ? 0 : Number(draft.price);
    if (comparePrice < price) return t('admin.comparePriceInvalid');
  }

  const stock = Number(draft.stock);
  if (draft.stock.trim() === '' || !Number.isInteger(stock) || stock < 0) {
    return t('validation.stockInvalid');
  }

  const minOrder = Number(draft.minOrder);
  if (draft.minOrder.trim() === '' || !Number.isInteger(minOrder) || minOrder < 1) {
    return t('validation.minOrderInvalid');
  }

  if (draft.colorHex.trim() !== '' && !/^#[0-9a-fA-F]{6}$/.test(draft.colorHex.trim())) {
    return t('validation.colorInvalid');
  }

  return null;
}

/** Request payload accepted by POST/PATCH /api/admin/products/variants. */
export function variantPayloadFromDraft(draft: VariantFormDraft) {
  const nameId = draft.nameId.trim();
  const sku = draft.sku.trim().toUpperCase();
  const colorHex = draft.colorHex.trim();

  return {
    nameId,
    nameEn: nameId,
    ...(sku === '' ? {} : { sku }),
    description: draft.description.trim() === '' ? null : draft.description.trim(),
    price: Number(draft.price),
    comparePrice: draft.comparePrice.trim() === '' ? null : Number(draft.comparePrice),
    stock: Number(draft.stock),
    minOrder: Number(draft.minOrder),
    colorHex: colorHex === '' ? null : colorHex.toLowerCase(),
    isActive: draft.isActive,
  };
}
