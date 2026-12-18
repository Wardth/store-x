import { randomUUID } from 'node:crypto';

import type { SupabaseClient } from '@supabase/supabase-js';
import type { z } from 'zod';

import {
  demoAdminAddProductImage,
  demoAdminAddVariantImage,
  demoAdminCreateDeliveryTimeSlot,
  demoAdminCreateProduct,
  demoAdminCreatePromo,
  demoAdminCreateShippingVehicle,
  demoAdminCreateVariant,
  demoAdminDeleteDeliveryTimeSlot,
  demoAdminDeleteVariant,
  demoAdminListProducts,
  demoAdminListPromos,
  demoAdminRemoveProductImage,
  demoAdminRemoveVariantImage,
  demoAdminSetDeliveryEnabled,
  demoAdminSetPrimaryProductImage,
  demoAdminSetPrimaryVariantImage,
  demoAdminUpdateDeliveryTimeSlot,
  demoAdminUpdateProduct,
  demoAdminUpdatePromo,
  demoAdminUpdateShippingVehicle,
  demoAdminUpdateVariant,
  demoListDeliveryTimeSlots,
  demoListShippingVehicles,
} from '@/lib/demo/store';
import { isDemoMode } from '@/lib/demo/mode';
import { AppError } from '@/lib/errors';
import {
  PRODUCT_IMAGE_BUCKET,
  PRODUCT_IMAGE_MAX_COUNT,
  isAllowedProductImageType,
  productImageExtension,
} from '@/lib/product-images';
import { asRow, asRows } from '@/lib/rows';
import { supportsProductMerchandising } from '@/lib/schema-support';
import { autoProductSku, autoVariantSku } from '@/lib/sku';
import { tryGetSupabaseAdmin } from '@/lib/supabase/server';
import { sanitizeText, slugify } from '@/lib/utils';
import {
  adminPromoCreateSchema,
  adminPromoUpdateSchema,
  adminProductCreateSchema,
  adminProductUpdateSchema,
  adminShippingVehicleCreateSchema,
  adminShippingVehicleUpdateSchema,
  adminVariantCreateSchema,
  adminVariantUpdateSchema,
} from '@/lib/validation';
import { productSelect } from '@/services/catalog.service';
import type {
  DeliverySettings,
  DeliveryTimeSlot,
  Product,
  ProductImage,
  ProductVariant,
  PromoCode,
  ShippingVehicle,
  VariantImage,
} from '@/types';

type AdminProductPatch = Omit<z.infer<typeof adminProductUpdateSchema>, 'productId'>;
export type AdminProductCreateInput = z.infer<typeof adminProductCreateSchema>;
export type AdminVariantCreateInput = z.infer<typeof adminVariantCreateSchema>;
export type AdminVariantUpdateInput = z.infer<typeof adminVariantUpdateSchema>;
export type AdminPromoCreateInput = z.infer<typeof adminPromoCreateSchema>;
export type AdminPromoUpdateInput = z.infer<typeof adminPromoUpdateSchema>;
export type AdminShippingVehicleCreateInput = z.infer<typeof adminShippingVehicleCreateSchema>;
export type AdminShippingVehicleUpdateInput = z.infer<typeof adminShippingVehicleUpdateSchema>;

const ADMIN_PRODUCT_LIMIT = 200;

function sanitizeSearchTerm(value: string): string {
  return sanitizeText(value).replace(/[%_,()*\\]/g, '').slice(0, 80);
}

function writeFailed(action: string, error: { message: string }): never {
  console.error(`[admin] ${action} failed:`, error.message);
  throw new AppError('conflict', { messageKey: 'admin.saveFailed' });
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (
    error &&
    typeof error === 'object' &&
    'message' in error &&
    typeof (error as { message: unknown }).message === 'string'
  ) {
    return (error as { message: string }).message;
  }
  return 'unknown';
}

/** Owner catalogue: every product, including hidden ones. */
export async function listAdminProducts(search?: string): Promise<Product[]> {
  if (isDemoMode()) return demoAdminListProducts({ search });

  const admin = tryGetSupabaseAdmin();
  if (!admin) {
    console.error('[admin] listAdminProducts skipped: Supabase is not configured.');
    return [];
  }

  let request = admin
    .from('products')
    .select(await productSelect())
    .order('name_id', { ascending: true })
    .limit(ADMIN_PRODUCT_LIMIT);

  const term = search ? sanitizeSearchTerm(search) : '';
  if (term) {
    request = request.or(
      `name_id.ilike.%${term}%,name_en.ilike.%${term}%,sku.ilike.%${term}%,brand.ilike.%${term}%`,
    );
  }

  const { data, error } = await request;
  if (error) {
    console.error('[admin] listAdminProducts failed:', error.message);
    throw new AppError('server_config');
  }

  return asRows<Product>(data);
}

/** Updates price/stock/visibility for one product. */
export async function updateAdminProduct(
  productId: string,
  patch: AdminProductPatch,
): Promise<Product> {
  if (isDemoMode()) {
    if (
      patch.compareAtPrice !== undefined &&
      patch.compareAtPrice !== null &&
      patch.price !== undefined &&
      patch.compareAtPrice < patch.price
    ) {
      throw new AppError('invalid_request', { messageKey: 'admin.comparePriceInvalid' });
    }
    return demoAdminUpdateProduct(productId, patch);
  }

  const admin = tryGetSupabaseAdmin();
  if (!admin) throw new AppError('server_config');

  const { data: current, error: readError } = await admin
    .from('products')
    .select('id, price, compare_at_price')
    .eq('id', productId)
    .maybeSingle<{ id: string; price: number | string; compare_at_price: number | string | null }>();

  if (readError) writeFailed('updateAdminProduct(read)', readError);
  if (!current) throw new AppError('product_not_found');

  const nextPrice = patch.price ?? Number(current.price);
  const nextCompare =
    patch.compareAtPrice !== undefined
      ? patch.compareAtPrice
      : current.compare_at_price === null
        ? null
        : Number(current.compare_at_price);

  if (nextCompare !== null && nextCompare < nextPrice) {
    throw new AppError('invalid_request', { messageKey: 'admin.comparePriceInvalid' });
  }

  // Merchandising columns live in migration 0009; skip them until it is applied.
  const merchandising = await supportsProductMerchandising();

  const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.price !== undefined) update.price = patch.price;
  if (patch.compareAtPrice !== undefined) update.compare_at_price = patch.compareAtPrice;
  if (patch.stock !== undefined) update.stock = patch.stock;
  if (patch.minOrder !== undefined) update.min_order = patch.minOrder;
  if (patch.isActive !== undefined) update.is_active = patch.isActive;
  if (patch.isFeatured !== undefined) update.is_featured = patch.isFeatured;
  if (merchandising) {
    if (patch.costPrice !== undefined) update.cost_price = patch.costPrice;
    if (patch.lowStockThreshold !== undefined) update.low_stock_threshold = patch.lowStockThreshold;
    if (patch.priceUnit !== undefined) update.price_unit = patch.priceUnit;
    if (patch.stockUnit !== undefined) update.stock_unit = patch.stockUnit;
    if (patch.materialType !== undefined) {
      update.material_type = patch.materialType?.trim() || null;
    }
    if (patch.isVisible !== undefined) update.is_visible = patch.isVisible;
  }

  const { data, error } = await admin
    .from('products')
    .update(update)
    .eq('id', productId)
    .select(await productSelect())
    .single();

  if (error) writeFailed('updateAdminProduct', error);

  const product = asRow<Product>(data);
  if (!product) throw new AppError('product_not_found');
  return product;
}

/** Owner panel: creates a new catalogue product. */
export async function createAdminProduct(input: AdminProductCreateInput): Promise<Product> {
  if (isDemoMode()) return demoAdminCreateProduct(input);

  const admin = tryGetSupabaseAdmin();
  if (!admin) throw new AppError('server_config');

  const { data: category, error: categoryError } = await admin
    .from('categories')
    .select('id')
    .eq('id', input.categoryId)
    .maybeSingle<{ id: string }>();

  if (categoryError) writeFailed('createAdminProduct(read category)', categoryError);
  if (!category) throw new AppError('not_found', { messageKey: 'admin.categoryNotFound' });

  const baseSlug = slugify(input.nameEn || input.nameId) || 'produk';
  const { data: existing, error: slugError } = await admin
    .from('products')
    .select('slug')
    .like('slug', `${baseSlug}%`);

  if (slugError) writeFailed('createAdminProduct(read slugs)', slugError);

  const taken = new Set(asRows<{ slug: string }>(existing).map((row) => row.slug));
  let slug = baseSlug;
  let suffix = 2;
  while (taken.has(slug)) {
    slug = `${baseSlug}-${suffix}`;
    suffix += 1;
  }

  // Merchandising columns live in migration 0009; skip them until it is applied.
  const merchandising = await supportsProductMerchandising();
  const explicitSku = input.sku;
  const skuSource = `${input.brand ?? ''} ${input.nameEn || input.nameId}`;

  const baseRow: Record<string, unknown> = {
    category_id: input.categoryId,
    slug,
    name_id: input.nameId,
    name_en: input.nameEn,
    description_id: input.descriptionId?.trim() || null,
    description_en: input.descriptionEn?.trim() || null,
    price: input.price,
    compare_at_price: input.compareAtPrice ?? null,
    unit: input.unit,
    stock: input.stock,
    min_order: input.minOrder ?? 1,
    brand: input.brand?.trim() || null,
    is_active: input.isActive ?? true,
    is_featured: input.isFeatured ?? false,
  };

  if (merchandising) {
    baseRow.cost_price = input.costPrice ?? null;
    baseRow.price_unit = input.priceUnit ?? null;
    baseRow.stock_unit = input.stockUnit ?? null;
    baseRow.low_stock_threshold = input.lowStockThreshold ?? 10;
    baseRow.material_type = input.materialType?.trim() || null;
    baseRow.is_visible = input.isVisible ?? true;
  }

  const select = await productSelect();
  // An explicit SKU is used as typed; a blank SKU is generated and retried on
  // collision (`autoProductSku` appends a random suffix).
  const maxAttempts = explicitSku ? 1 : 4;
  let failure: { code?: string; message: string } | null = null;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const sku = explicitSku ?? autoProductSku(skuSource);
    const { data, error } = await admin
      .from('products')
      .insert({ ...baseRow, sku })
      .select(select)
      .single();

    if (!error) {
      const product = asRow<Product>(data);
      if (!product) throw new AppError('conflict', { messageKey: 'admin.saveFailed' });
      return product;
    }

    failure = error;
    // Only regenerate when the clash is on the auto-generated SKU.
    const skuClash = error.code === '23505' && !explicitSku;
    if (!skuClash) break;
  }

  if (failure?.code === '23505') {
    throw new AppError('conflict', { messageKey: 'admin.skuExists' });
  }
  writeFailed('createAdminProduct', failure ?? { message: 'unknown' });
  throw new AppError('conflict', { messageKey: 'admin.saveFailed' });
}

const VARIANT_SELECT = '*, variant_images(*)';

/** Owner panel: adds a colour option to an existing product. */
export async function createAdminVariant(
  input: AdminVariantCreateInput,
): Promise<ProductVariant> {
  if (isDemoMode()) return demoAdminCreateVariant(input);

  const admin = tryGetSupabaseAdmin();
  if (!admin) throw new AppError('server_config');

  const { data: product, error: productError } = await admin
    .from('products')
    .select('id, sku')
    .eq('id', input.productId)
    .maybeSingle<{ id: string; sku: string }>();

  if (productError) writeFailed('createAdminVariant(read product)', productError);
  if (!product) throw new AppError('product_not_found');

  // SKU is optional: blank derives `<product sku>-<colour>` and is retried with
  // a random suffix when another colour already took that SKU.
  const explicitSku = input.sku;
  const maxAttempts = explicitSku ? 1 : 4;
  let variant: ProductVariant | null = null;
  let failure: { code?: string; message: string } | null = null;

  for (let attempt = 0; attempt < maxAttempts && !variant; attempt += 1) {
    const sku = explicitSku ?? autoVariantSku(product.sku, input.nameId);
    const { data, error } = await admin
      .from('product_variants')
      .insert({
        product_id: input.productId,
        name_id: input.nameId,
        name_en: input.nameEn,
        sku,
        color_hex: input.colorHex ?? null,
        price: input.price ?? null,
        stock: input.stock,
        sort_order: input.sortOrder ?? 0,
        is_active: input.isActive ?? true,
      })
      .select(VARIANT_SELECT)
      .single();

    if (!error) {
      variant = asRow<ProductVariant>(data);
      break;
    }

    failure = error;
    const skuClash = error.code === '23505' && error.message.includes('sku');
    if (skuClash && !explicitSku) continue;
    break;
  }

  if (!variant) {
    if (failure?.code === '23505') {
      const messageKey = failure.message.includes('sku')
        ? 'admin.variantSkuExists'
        : 'admin.variantNameExists';
      throw new AppError('conflict', { messageKey });
    }
    writeFailed('createAdminVariant', failure ?? { message: 'unknown' });
    throw new AppError('conflict', { messageKey: 'admin.saveFailed' });
  }

  return variant;
}

/** Owner panel: renames, reprices, restocks, or hides a colour option. */
export async function updateAdminVariant(
  input: AdminVariantUpdateInput,
): Promise<ProductVariant> {
  if (isDemoMode()) return demoAdminUpdateVariant(input);

  const admin = tryGetSupabaseAdmin();
  if (!admin) throw new AppError('server_config');

  const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (input.nameId !== undefined) update.name_id = input.nameId;
  if (input.nameEn !== undefined) update.name_en = input.nameEn;
  if (input.sku !== undefined) update.sku = input.sku;
  if (input.colorHex !== undefined) update.color_hex = input.colorHex;
  if (input.price !== undefined) update.price = input.price;
  if (input.stock !== undefined) update.stock = input.stock;
  if (input.sortOrder !== undefined) update.sort_order = input.sortOrder;
  if (input.isActive !== undefined) update.is_active = input.isActive;

  const { data, error } = await admin
    .from('product_variants')
    .update(update)
    .eq('id', input.variantId)
    .select(VARIANT_SELECT)
    .maybeSingle();

  if (error) {
    if (error.code === '23505') {
      const messageKey = error.message.includes('sku')
        ? 'admin.variantSkuExists'
        : 'admin.variantNameExists';
      throw new AppError('conflict', { messageKey });
    }
    writeFailed('updateAdminVariant', error);
  }

  const variant = asRow<ProductVariant>(data);
  if (!variant) throw new AppError('not_found', { messageKey: 'admin.variantNotFound' });
  return variant;
}

/** Owner panel: removes a colour option (cart lines cascade, orders keep snapshots). */
export async function deleteAdminVariant(variantId: string): Promise<void> {
  if (isDemoMode()) {
    demoAdminDeleteVariant(variantId);
    return;
  }

  const admin = tryGetSupabaseAdmin();
  if (!admin) throw new AppError('server_config');

  const { data, error } = await admin
    .from('product_variants')
    .delete()
    .eq('id', variantId)
    .select('id')
    .maybeSingle<{ id: string }>();

  if (error) writeFailed('deleteAdminVariant', error);
  if (!data) throw new AppError('not_found', { messageKey: 'admin.variantNotFound' });
}

export interface AdminProductImageUpload {
  productId: string;
  contentType: string;
  bytes: Uint8Array;
  alt?: string | null;
  isPrimary?: boolean;
}

export interface AdminVariantImageUpload {
  variantId: string;
  contentType: string;
  bytes: Uint8Array;
  alt?: string | null;
  isPrimary?: boolean;
}

/** Photos are returned primary-first so the first entry is the storefront cover. */
async function listAdminProductImages(
  admin: SupabaseClient,
  productId: string,
): Promise<ProductImage[]> {
  const { data, error } = await admin
    .from('product_images')
    .select('*')
    .eq('product_id', productId)
    .order('is_primary', { ascending: false })
    .order('sort_order', { ascending: true });

  if (error) writeFailed('listAdminProductImages', error);
  return asRows<ProductImage>(data);
}

/** Extracts the Storage object path from a public bucket URL. */
function storagePathFromPublicUrl(url: string): string | null {
  const marker = `/storage/v1/object/public/${PRODUCT_IMAGE_BUCKET}/`;
  const index = url.indexOf(marker);
  if (index === -1) return null;

  const path = url.slice(index + marker.length).split('?')[0];
  return path ? decodeURIComponent(path) : null;
}

/** Owner panel photo upload. Demo mode keeps the photo as an in-memory data URL. */
export async function addAdminProductImage(
  input: AdminProductImageUpload,
): Promise<ProductImage[]> {
  if (!isAllowedProductImageType(input.contentType)) {
    throw new AppError('invalid_request', { messageKey: 'admin.imageTypeInvalid' });
  }

  if (isDemoMode()) {
    const dataUrl = `data:${input.contentType};base64,${Buffer.from(input.bytes).toString('base64')}`;
    return demoAdminAddProductImage({
      productId: input.productId,
      url: dataUrl,
      alt: input.alt ?? undefined,
      isPrimary: input.isPrimary,
    });
  }

  const admin = tryGetSupabaseAdmin();
  if (!admin) throw new AppError('server_config');

  const { data: product, error: productError } = await admin
    .from('products')
    .select('id, name_id')
    .eq('id', input.productId)
    .maybeSingle<{ id: string; name_id: string }>();

  if (productError) writeFailed('addAdminProductImage(read product)', productError);
  if (!product) throw new AppError('product_not_found');

  const images = await listAdminProductImages(admin, input.productId);
  if (images.length >= PRODUCT_IMAGE_MAX_COUNT) {
    throw new AppError('invalid_request', {
      messageKey: 'admin.imageLimit',
      details: { count: String(PRODUCT_IMAGE_MAX_COUNT) },
    });
  }

  const makePrimary = Boolean(input.isPrimary) || images.length === 0;
  const sortOrder = images.reduce((max, image) => Math.max(max, image.sort_order), -1) + 1;
  const extension = productImageExtension(input.contentType);
  const objectPath = `${input.productId}/${Date.now()}-${randomUUID()}.${extension}`;
  const bucket = admin.storage.from(PRODUCT_IMAGE_BUCKET);

  const { error: uploadError } = await bucket.upload(objectPath, Buffer.from(input.bytes), {
    contentType: input.contentType,
    cacheControl: '31536000',
    upsert: false,
  });

  if (uploadError) {
    console.error('[admin] addAdminProductImage(upload) failed:', uploadError.message);
    throw new AppError('server_config', { messageKey: 'admin.imageUploadFailed' });
  }

  const publicUrl = bucket.getPublicUrl(objectPath).data.publicUrl;

  try {
    if (makePrimary) {
      const { error: resetError } = await admin
        .from('product_images')
        .update({ is_primary: false })
        .eq('product_id', input.productId);
      if (resetError) throw resetError;
    }

    const { error: insertError } = await admin.from('product_images').insert({
      product_id: input.productId,
      url: publicUrl,
      alt: input.alt?.trim() || product.name_id,
      sort_order: sortOrder,
      is_primary: makePrimary,
    });
    if (insertError) throw insertError;
  } catch (error) {
    // Do not leave an orphaned object when the metadata insert fails.
    await bucket.remove([objectPath]);
    writeFailed('addAdminProductImage', { message: errorMessage(error) });
  }

  return listAdminProductImages(admin, input.productId);
}

export async function removeAdminProductImage(
  productId: string,
  imageId: string,
): Promise<ProductImage[]> {
  if (isDemoMode()) return demoAdminRemoveProductImage(productId, imageId);

  const admin = tryGetSupabaseAdmin();
  if (!admin) throw new AppError('server_config');

  const { data: image, error: readError } = await admin
    .from('product_images')
    .select('id, product_id, url, is_primary')
    .eq('id', imageId)
    .eq('product_id', productId)
    .maybeSingle<{
      id: string;
      product_id: string;
      url: string;
      is_primary: boolean;
    }>();

  if (readError) writeFailed('removeAdminProductImage(read)', readError);
  if (!image) throw new AppError('not_found', { messageKey: 'admin.imageNotFound' });

  const { error: deleteError } = await admin
    .from('product_images')
    .delete()
    .eq('id', imageId)
    .eq('product_id', productId);

  if (deleteError) writeFailed('removeAdminProductImage', deleteError);

  if (image.is_primary) {
    const remaining = await listAdminProductImages(admin, productId);
    const nextPrimary = remaining[0];
    if (nextPrimary) {
      const { error: promoteError } = await admin
        .from('product_images')
        .update({ is_primary: true })
        .eq('id', nextPrimary.id);
      if (promoteError) writeFailed('removeAdminProductImage(promote)', promoteError);
    }
  }

  const objectPath = storagePathFromPublicUrl(image.url);
  if (objectPath) {
    const { error: removeError } = await admin.storage
      .from(PRODUCT_IMAGE_BUCKET)
      .remove([objectPath]);
    if (removeError) {
      // The database row is already gone; a stale object is harmless.
      console.error('[admin] removeAdminProductImage(storage) failed:', removeError.message);
    }
  }

  return listAdminProductImages(admin, productId);
}

export async function setPrimaryAdminProductImage(
  productId: string,
  imageId: string,
): Promise<ProductImage[]> {
  if (isDemoMode()) return demoAdminSetPrimaryProductImage(productId, imageId);

  const admin = tryGetSupabaseAdmin();
  if (!admin) throw new AppError('server_config');

  const { data: image, error: readError } = await admin
    .from('product_images')
    .select('id')
    .eq('id', imageId)
    .eq('product_id', productId)
    .maybeSingle<{ id: string }>();

  if (readError) writeFailed('setPrimaryAdminProductImage(read)', readError);
  if (!image) throw new AppError('not_found', { messageKey: 'admin.imageNotFound' });

  const { error: resetError } = await admin
    .from('product_images')
    .update({ is_primary: false })
    .eq('product_id', productId);
  if (resetError) writeFailed('setPrimaryAdminProductImage(reset)', resetError);

  const { error: promoteError } = await admin
    .from('product_images')
    .update({ is_primary: true })
    .eq('id', imageId)
    .eq('product_id', productId);
  if (promoteError) writeFailed('setPrimaryAdminProductImage(promote)', promoteError);

  return listAdminProductImages(admin, productId);
}

/** Colour photos are returned primary-first so the first entry is the swatch cover. */
async function listAdminVariantImages(
  admin: SupabaseClient,
  variantId: string,
): Promise<VariantImage[]> {
  const { data, error } = await admin
    .from('variant_images')
    .select('*')
    .eq('variant_id', variantId)
    .order('is_primary', { ascending: false })
    .order('sort_order', { ascending: true });

  if (error) writeFailed('listAdminVariantImages', error);
  return asRows<VariantImage>(data);
}

/** Owner panel colour photo upload; shares the `products` bucket with product photos. */
export async function addAdminVariantImage(
  input: AdminVariantImageUpload,
): Promise<VariantImage[]> {
  if (!isAllowedProductImageType(input.contentType)) {
    throw new AppError('invalid_request', { messageKey: 'admin.imageTypeInvalid' });
  }

  if (isDemoMode()) {
    const dataUrl = `data:${input.contentType};base64,${Buffer.from(input.bytes).toString('base64')}`;
    return demoAdminAddVariantImage({
      variantId: input.variantId,
      url: dataUrl,
      alt: input.alt ?? undefined,
      isPrimary: input.isPrimary,
    });
  }

  const admin = tryGetSupabaseAdmin();
  if (!admin) throw new AppError('server_config');

  const { data: variant, error: variantError } = await admin
    .from('product_variants')
    .select('id, name_id')
    .eq('id', input.variantId)
    .maybeSingle<{ id: string; name_id: string }>();

  if (variantError) writeFailed('addAdminVariantImage(read variant)', variantError);
  if (!variant) throw new AppError('not_found', { messageKey: 'admin.variantNotFound' });

  const images = await listAdminVariantImages(admin, input.variantId);
  if (images.length >= PRODUCT_IMAGE_MAX_COUNT) {
    throw new AppError('invalid_request', {
      messageKey: 'admin.imageLimit',
      details: { count: String(PRODUCT_IMAGE_MAX_COUNT) },
    });
  }

  const makePrimary = Boolean(input.isPrimary) || images.length === 0;
  const sortOrder = images.reduce((max, image) => Math.max(max, image.sort_order), -1) + 1;
  const extension = productImageExtension(input.contentType);
  const objectPath = `variants/${input.variantId}/${Date.now()}-${randomUUID()}.${extension}`;
  const bucket = admin.storage.from(PRODUCT_IMAGE_BUCKET);

  const { error: uploadError } = await bucket.upload(objectPath, Buffer.from(input.bytes), {
    contentType: input.contentType,
    cacheControl: '31536000',
    upsert: false,
  });

  if (uploadError) {
    console.error('[admin] addAdminVariantImage(upload) failed:', uploadError.message);
    throw new AppError('server_config', { messageKey: 'admin.imageUploadFailed' });
  }

  const publicUrl = bucket.getPublicUrl(objectPath).data.publicUrl;

  try {
    if (makePrimary) {
      const { error: resetError } = await admin
        .from('variant_images')
        .update({ is_primary: false })
        .eq('variant_id', input.variantId);
      if (resetError) throw resetError;
    }

    const { error: insertError } = await admin.from('variant_images').insert({
      variant_id: input.variantId,
      url: publicUrl,
      alt: input.alt?.trim() || variant.name_id,
      sort_order: sortOrder,
      is_primary: makePrimary,
    });
    if (insertError) throw insertError;
  } catch (error) {
    // Do not leave an orphaned object when the metadata insert fails.
    await bucket.remove([objectPath]);
    writeFailed('addAdminVariantImage', { message: errorMessage(error) });
  }

  return listAdminVariantImages(admin, input.variantId);
}

export async function removeAdminVariantImage(
  variantId: string,
  imageId: string,
): Promise<VariantImage[]> {
  if (isDemoMode()) return demoAdminRemoveVariantImage(variantId, imageId);

  const admin = tryGetSupabaseAdmin();
  if (!admin) throw new AppError('server_config');

  const { data: image, error: readError } = await admin
    .from('variant_images')
    .select('id, variant_id, url, is_primary')
    .eq('id', imageId)
    .eq('variant_id', variantId)
    .maybeSingle<{
      id: string;
      variant_id: string;
      url: string;
      is_primary: boolean;
    }>();

  if (readError) writeFailed('removeAdminVariantImage(read)', readError);
  if (!image) throw new AppError('not_found', { messageKey: 'admin.imageNotFound' });

  const { error: deleteError } = await admin
    .from('variant_images')
    .delete()
    .eq('id', imageId)
    .eq('variant_id', variantId);

  if (deleteError) writeFailed('removeAdminVariantImage', deleteError);

  if (image.is_primary) {
    const remaining = await listAdminVariantImages(admin, variantId);
    const nextPrimary = remaining[0];
    if (nextPrimary) {
      const { error: promoteError } = await admin
        .from('variant_images')
        .update({ is_primary: true })
        .eq('id', nextPrimary.id);
      if (promoteError) writeFailed('removeAdminVariantImage(promote)', promoteError);
    }
  }

  const objectPath = storagePathFromPublicUrl(image.url);
  if (objectPath) {
    const { error: removeError } = await admin.storage
      .from(PRODUCT_IMAGE_BUCKET)
      .remove([objectPath]);
    if (removeError) {
      // The database row is already gone; a stale object is harmless.
      console.error('[admin] removeAdminVariantImage(storage) failed:', removeError.message);
    }
  }

  return listAdminVariantImages(admin, variantId);
}

export async function setPrimaryAdminVariantImage(
  variantId: string,
  imageId: string,
): Promise<VariantImage[]> {
  if (isDemoMode()) return demoAdminSetPrimaryVariantImage(variantId, imageId);

  const admin = tryGetSupabaseAdmin();
  if (!admin) throw new AppError('server_config');

  const { data: image, error: readError } = await admin
    .from('variant_images')
    .select('id')
    .eq('id', imageId)
    .eq('variant_id', variantId)
    .maybeSingle<{ id: string }>();

  if (readError) writeFailed('setPrimaryAdminVariantImage(read)', readError);
  if (!image) throw new AppError('not_found', { messageKey: 'admin.imageNotFound' });

  // `variant_images_one_primary_idx` allows a single primary per colour.
  const { error: resetError } = await admin
    .from('variant_images')
    .update({ is_primary: false })
    .eq('variant_id', variantId);
  if (resetError) writeFailed('setPrimaryAdminVariantImage(reset)', resetError);

  const { error: promoteError } = await admin
    .from('variant_images')
    .update({ is_primary: true })
    .eq('id', imageId)
    .eq('variant_id', variantId);
  if (promoteError) writeFailed('setPrimaryAdminVariantImage(promote)', promoteError);

  return listAdminVariantImages(admin, variantId);
}

export async function listAdminPromos(): Promise<PromoCode[]> {
  if (isDemoMode()) return demoAdminListPromos();

  const admin = tryGetSupabaseAdmin();
  if (!admin) {
    console.error('[admin] listAdminPromos skipped: Supabase is not configured.');
    return [];
  }

  const { data, error } = await admin
    .from('promo_codes')
    .select('*')
    .order('starts_at', { ascending: false });

  if (error) {
    console.error('[admin] listAdminPromos failed:', error.message);
    throw new AppError('server_config');
  }

  return asRows<PromoCode>(data);
}

export async function createAdminPromo(input: AdminPromoCreateInput): Promise<PromoCode> {
  if (isDemoMode()) {
    return demoAdminCreatePromo({
      code: input.code,
      description: input.description ?? null,
      discountType: input.discountType,
      discountValue: input.discountValue,
      minTransaction: input.minTransaction ?? 0,
      maxDiscount: input.maxDiscount ?? null,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      usageLimit: input.usageLimit ?? null,
      perUserLimit: input.perUserLimit ?? 1,
      isActive: input.isActive ?? true,
    });
  }

  const admin = tryGetSupabaseAdmin();
  if (!admin) throw new AppError('server_config');

  const { data, error } = await admin
    .from('promo_codes')
    .insert({
      code: input.code,
      description_id: input.description ?? null,
      description_en: input.description ?? null,
      discount_type: input.discountType,
      discount_value: input.discountValue,
      min_transaction: input.minTransaction ?? 0,
      max_discount: input.maxDiscount ?? null,
      starts_at: input.startsAt,
      ends_at: input.endsAt,
      usage_limit: input.usageLimit ?? null,
      per_user_limit: input.perUserLimit ?? 1,
      is_active: input.isActive ?? true,
    })
    .select('*')
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new AppError('conflict', { messageKey: 'admin.promoCodeExists' });
    }
    writeFailed('createAdminPromo', error);
  }

  const promo = asRow<PromoCode>(data);
  if (!promo) throw new AppError('conflict', { messageKey: 'admin.saveFailed' });
  return promo;
}

export async function updateAdminPromo(
  promoId: string,
  patch: Omit<AdminPromoUpdateInput, 'promoId'>,
): Promise<PromoCode> {
  if (isDemoMode()) {
    const demoPatch: Parameters<typeof demoAdminUpdatePromo>[1] = {};
    if (patch.code !== undefined) demoPatch.code = patch.code;
    if (patch.description !== undefined) demoPatch.description = patch.description ?? null;
    if (patch.discountType !== undefined) demoPatch.discountType = patch.discountType;
    if (patch.discountValue !== undefined) demoPatch.discountValue = patch.discountValue;
    if (patch.minTransaction !== undefined) demoPatch.minTransaction = patch.minTransaction;
    if (patch.maxDiscount !== undefined) demoPatch.maxDiscount = patch.maxDiscount;
    if (patch.startsAt !== undefined) demoPatch.startsAt = patch.startsAt;
    if (patch.endsAt !== undefined) demoPatch.endsAt = patch.endsAt;
    if (patch.usageLimit !== undefined) demoPatch.usageLimit = patch.usageLimit;
    if (patch.perUserLimit !== undefined) demoPatch.perUserLimit = patch.perUserLimit;
    if (patch.isActive !== undefined) demoPatch.isActive = patch.isActive;

    return demoAdminUpdatePromo(promoId, demoPatch);
  }

  const admin = tryGetSupabaseAdmin();
  if (!admin) throw new AppError('server_config');

  const { data: current, error: readError } = await admin
    .from('promo_codes')
    .select('*')
    .eq('id', promoId)
    .maybeSingle<PromoCode>();

  if (readError) writeFailed('updateAdminPromo(read)', readError);
  if (!current) throw new AppError('not_found', { messageKey: 'admin.promoNotFound' });

  const nextStartsAt = patch.startsAt ?? current.starts_at;
  const nextEndsAt = patch.endsAt ?? current.ends_at;
  const nextType = patch.discountType ?? current.discount_type;
  const nextValue = patch.discountValue ?? current.discount_value;

  if (new Date(nextEndsAt).getTime() <= new Date(nextStartsAt).getTime()) {
    throw new AppError('invalid_request', { messageKey: 'admin.dateRangeInvalid' });
  }
  if (nextType === 'percentage' && nextValue > 100) {
    throw new AppError('invalid_request', { messageKey: 'admin.percentageMax' });
  }

  const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.code !== undefined) update.code = patch.code;
  if (patch.description !== undefined) {
    update.description_id = patch.description ?? null;
    update.description_en = patch.description ?? null;
  }
  if (patch.discountType !== undefined) update.discount_type = patch.discountType;
  if (patch.discountValue !== undefined) update.discount_value = patch.discountValue;
  if (patch.minTransaction !== undefined) update.min_transaction = patch.minTransaction;
  if (patch.maxDiscount !== undefined) update.max_discount = patch.maxDiscount;
  if (patch.startsAt !== undefined) update.starts_at = patch.startsAt;
  if (patch.endsAt !== undefined) update.ends_at = patch.endsAt;
  if (patch.usageLimit !== undefined) update.usage_limit = patch.usageLimit;
  if (patch.perUserLimit !== undefined) update.per_user_limit = patch.perUserLimit;
  if (patch.isActive !== undefined) update.is_active = patch.isActive;

  const { data, error } = await admin
    .from('promo_codes')
    .update(update)
    .eq('id', promoId)
    .select('*')
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new AppError('conflict', { messageKey: 'admin.promoCodeExists' });
    }
    writeFailed('updateAdminPromo', error);
  }

  const promo = asRow<PromoCode>(data);
  if (!promo) throw new AppError('not_found', { messageKey: 'admin.promoNotFound' });
  return promo;
}

export async function listAdminShippingVehicles(): Promise<ShippingVehicle[]> {
  if (isDemoMode()) return demoListShippingVehicles(false);

  const admin = tryGetSupabaseAdmin();
  if (!admin) {
    console.error('[admin] listAdminShippingVehicles skipped: Supabase is not configured.');
    return [];
  }

  const { data, error } = await admin
    .from('shipping_vehicles')
    .select('*')
    .order('sort_order', { ascending: true })
    .order('name_id', { ascending: true });

  if (error) {
    console.error('[admin] listAdminShippingVehicles failed:', error.message);
    throw new AppError('server_config');
  }

  return asRows<ShippingVehicle>(data);
}

export async function createAdminShippingVehicle(
  input: AdminShippingVehicleCreateInput,
): Promise<ShippingVehicle> {
  if (isDemoMode()) {
    return demoAdminCreateShippingVehicle({
      nameId: input.nameId,
      nameEn: input.nameEn,
      descriptionId: input.descriptionId ?? null,
      descriptionEn: input.descriptionEn ?? null,
      fee: input.fee,
      sortOrder: input.sortOrder ?? 0,
      isActive: input.isActive ?? true,
    });
  }

  const admin = tryGetSupabaseAdmin();
  if (!admin) throw new AppError('server_config');

  const { data, error } = await admin
    .from('shipping_vehicles')
    .insert({
      name_id: input.nameId,
      name_en: input.nameEn,
      description_id: input.descriptionId ?? null,
      description_en: input.descriptionEn ?? null,
      fee: input.fee,
      sort_order: input.sortOrder ?? 0,
      is_active: input.isActive ?? true,
    })
    .select('*')
    .single();

  if (error) writeFailed('createAdminShippingVehicle', error);
  const vehicle = asRow<ShippingVehicle>(data);
  if (!vehicle) throw new AppError('conflict', { messageKey: 'admin.saveFailed' });
  return vehicle;
}

export async function updateAdminShippingVehicle(
  vehicleId: string,
  patch: Omit<AdminShippingVehicleUpdateInput, 'vehicleId'>,
): Promise<ShippingVehicle> {
  if (isDemoMode()) {
    const demoPatch: Parameters<typeof demoAdminUpdateShippingVehicle>[1] = {};
    if (patch.nameId !== undefined) demoPatch.nameId = patch.nameId;
    if (patch.nameEn !== undefined) demoPatch.nameEn = patch.nameEn;
    if (patch.descriptionId !== undefined) demoPatch.descriptionId = patch.descriptionId ?? null;
    if (patch.descriptionEn !== undefined) demoPatch.descriptionEn = patch.descriptionEn ?? null;
    if (patch.fee !== undefined) demoPatch.fee = patch.fee;
    if (patch.sortOrder !== undefined) demoPatch.sortOrder = patch.sortOrder;
    if (patch.isActive !== undefined) demoPatch.isActive = patch.isActive;

    return demoAdminUpdateShippingVehicle(vehicleId, demoPatch);
  }

  const admin = tryGetSupabaseAdmin();
  if (!admin) throw new AppError('server_config');

  const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.nameId !== undefined) update.name_id = patch.nameId;
  if (patch.nameEn !== undefined) update.name_en = patch.nameEn;
  if (patch.descriptionId !== undefined) update.description_id = patch.descriptionId ?? null;
  if (patch.descriptionEn !== undefined) update.description_en = patch.descriptionEn ?? null;
  if (patch.fee !== undefined) update.fee = patch.fee;
  if (patch.sortOrder !== undefined) update.sort_order = patch.sortOrder;
  if (patch.isActive !== undefined) update.is_active = patch.isActive;

  const { data, error } = await admin
    .from('shipping_vehicles')
    .update(update)
    .eq('id', vehicleId)
    .select('*')
    .maybeSingle();

  if (error) writeFailed('updateAdminShippingVehicle', error);
  const vehicle = asRow<ShippingVehicle>(data);
  if (!vehicle) throw new AppError('not_found', { messageKey: 'admin.shippingNotFound' });
  return vehicle;
}

/* -------------------------------------------------------------------------- */
/* Delivery settings & time slots                                             */
/* -------------------------------------------------------------------------- */

export async function updateAdminDeliverySettings(isEnabled: boolean): Promise<DeliverySettings> {
  if (isDemoMode()) return demoAdminSetDeliveryEnabled(isEnabled);

  const admin = tryGetSupabaseAdmin();
  if (!admin) throw new AppError('server_config');

  const { data, error } = await admin
    .from('delivery_settings')
    .upsert(
      { id: true, is_enabled: isEnabled, updated_at: new Date().toISOString() },
      { onConflict: 'id' },
    )
    .select('is_enabled, updated_at')
    .single();

  if (error) writeFailed('updateAdminDeliverySettings', error);
  const settings = asRow<DeliverySettings>(data);
  if (!settings) throw new AppError('conflict', { messageKey: 'admin.saveFailed' });
  return settings;
}

export async function listAdminDeliveryTimeSlots(): Promise<DeliveryTimeSlot[]> {
  if (isDemoMode()) return demoListDeliveryTimeSlots(false);

  const admin = tryGetSupabaseAdmin();
  if (!admin) {
    console.error('[admin] listAdminDeliveryTimeSlots skipped: Supabase is not configured.');
    return [];
  }

  const { data, error } = await admin
    .from('delivery_time_slots')
    .select('*')
    .order('sort_order', { ascending: true })
    .order('time_of_day', { ascending: true });

  if (error) {
    console.error('[admin] listAdminDeliveryTimeSlots failed:', error.message);
    throw new AppError('server_config');
  }

  return asRows<DeliveryTimeSlot>(data);
}

export async function createAdminDeliveryTimeSlot(time: string): Promise<DeliveryTimeSlot> {
  if (isDemoMode()) return demoAdminCreateDeliveryTimeSlot(time);

  const admin = tryGetSupabaseAdmin();
  if (!admin) throw new AppError('server_config');

  const existing = await listAdminDeliveryTimeSlots();
  const nextSort = existing.reduce((max, slot) => Math.max(max, slot.sort_order), 0) + 1;

  const { data, error } = await admin
    .from('delivery_time_slots')
    .insert({ time_of_day: time, sort_order: nextSort, is_active: true })
    .select('*')
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new AppError('conflict', { messageKey: 'admin.deliverySlotExists' });
    }
    writeFailed('createAdminDeliveryTimeSlot', error);
  }

  const slot = asRow<DeliveryTimeSlot>(data);
  if (!slot) throw new AppError('conflict', { messageKey: 'admin.saveFailed' });
  return slot;
}

export async function updateAdminDeliveryTimeSlot(input: {
  slotId: string;
  time?: string;
  isActive?: boolean;
}): Promise<DeliveryTimeSlot> {
  if (isDemoMode()) {
    return demoAdminUpdateDeliveryTimeSlot(input.slotId, {
      ...(input.time !== undefined ? { timeOfDay: input.time } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    });
  }

  const admin = tryGetSupabaseAdmin();
  if (!admin) throw new AppError('server_config');

  const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (input.time !== undefined) update.time_of_day = input.time;
  if (input.isActive !== undefined) update.is_active = input.isActive;

  const { data, error } = await admin
    .from('delivery_time_slots')
    .update(update)
    .eq('id', input.slotId)
    .select('*')
    .maybeSingle();

  if (error) {
    if (error.code === '23505') {
      throw new AppError('conflict', { messageKey: 'admin.deliverySlotExists' });
    }
    writeFailed('updateAdminDeliveryTimeSlot', error);
  }

  const slot = asRow<DeliveryTimeSlot>(data);
  if (!slot) throw new AppError('not_found', { messageKey: 'admin.deliverySlotNotFound' });
  return slot;
}

export async function deleteAdminDeliveryTimeSlot(slotId: string): Promise<void> {
  if (isDemoMode()) {
    demoAdminDeleteDeliveryTimeSlot(slotId);
    return;
  }

  const admin = tryGetSupabaseAdmin();
  if (!admin) throw new AppError('server_config');

  const { data, error } = await admin
    .from('delivery_time_slots')
    .delete()
    .eq('id', slotId)
    .select('id')
    .maybeSingle();

  if (error) writeFailed('deleteAdminDeliveryTimeSlot', error);
  if (!data) throw new AppError('not_found', { messageKey: 'admin.deliverySlotNotFound' });
}
