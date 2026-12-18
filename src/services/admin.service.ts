import { randomUUID } from 'node:crypto';

import type { SupabaseClient } from '@supabase/supabase-js';
import type { z } from 'zod';

import {
  demoAdminAddProductImage,
  demoAdminAddVariantImage,
  demoAdminCreateCategory,
  demoAdminCreateDeliveryTimeSlot,
  demoAdminCreateProduct,
  demoAdminCreateProductBundle,
  demoAdminCreatePromo,
  demoAdminCreateShippingVehicle,
  demoAdminCreateVariant,
  demoAdminDeleteDeliveryTimeSlot,
  demoAdminDeleteVariant,
  demoAdminGetProduct,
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
  type ProductImageContentType,
} from '@/lib/product-images';
import { asRow, asRows } from '@/lib/rows';
import { supportsProductMerchandising, supportsVariantDetails } from '@/lib/schema-support';
import { autoProductSku, autoVariantSku } from '@/lib/sku';
import { supportsProductVariants } from '@/lib/variant-schema';
import { tryGetSupabaseAdmin } from '@/lib/supabase/server';
import { normalizeWhitespace, sanitizeText, slugify } from '@/lib/utils';
import {
  adminCategoryCreateSchema,
  adminProductBundleSchema,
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
  Category,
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
export type AdminProductBundleInput = z.infer<typeof adminProductBundleSchema>;
export type AdminCategoryCreateInput = z.infer<typeof adminCategoryCreateSchema>;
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

/**
 * PostgREST/Postgres signal that a table or column is missing (migrations
 * 0008–0011 not applied yet). Turned into an actionable owner-facing error
 * instead of the generic "save failed" toast.
 */
function isMissingSchemaError(error: { code?: string; message: string } | null | undefined): boolean {
  if (!error) return false;
  if (error.code === 'PGRST205' || error.code === '42P01' || error.code === '42703') return true;
  const message = error.message.toLowerCase();
  return message.includes('could not find the table') || message.includes('does not exist');
}

/** Throws the actionable "run the variant migrations" error. */
function variantSchemaMissing(): never {
  throw new AppError('invalid_request', { messageKey: 'admin.variantSchemaMissing' });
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

/** Owner panel: reads one product with its images and variants. */
export async function getAdminProduct(productId: string): Promise<Product | null> {
  if (isDemoMode()) return demoAdminGetProduct(productId);

  const admin = tryGetSupabaseAdmin();
  if (!admin) return null;

  const { data, error } = await admin
    .from('products')
    .select(await productSelect())
    .eq('id', productId)
    .maybeSingle();

  if (error) {
    console.error('[admin] getAdminProduct failed:', error.message);
    throw new AppError('server_config');
  }

  return asRow<Product>(data);
}

/** Updates price/stock/visibility (and the main product info) for one product. */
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

  if (patch.categoryId !== undefined) {
    const { data: category, error: categoryError } = await admin
      .from('categories')
      .select('id')
      .eq('id', patch.categoryId)
      .maybeSingle<{ id: string }>();

    if (categoryError) writeFailed('updateAdminProduct(read category)', categoryError);
    if (!category) throw new AppError('not_found', { messageKey: 'admin.categoryNotFound' });
  }

  // Merchandising columns live in migration 0009; skip them until it is applied.
  const merchandising = await supportsProductMerchandising();

  const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.categoryId !== undefined) update.category_id = patch.categoryId;
  if (patch.sku !== undefined) update.sku = patch.sku;
  if (patch.nameId !== undefined) update.name_id = patch.nameId;
  if (patch.nameEn !== undefined) update.name_en = patch.nameEn;
  if (patch.descriptionId !== undefined) {
    update.description_id = patch.descriptionId?.trim() || null;
  }
  if (patch.descriptionEn !== undefined) {
    update.description_en = patch.descriptionEn?.trim() || null;
  }
  if (patch.brand !== undefined) update.brand = patch.brand?.trim() || null;
  if (patch.unit !== undefined) update.unit = patch.unit;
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

  if (error) {
    if (error.code === '23505' && error.message.includes('sku')) {
      throw new AppError('conflict', { messageKey: 'admin.skuExists' });
    }
    writeFailed('updateAdminProduct', error);
  }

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
    name_en: input.nameEn ?? input.nameId,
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

/** Owner form: inline category creation; an existing name (any case) is reused. */
export async function createAdminCategory(input: AdminCategoryCreateInput): Promise<Category> {
  const name = normalizeWhitespace(input.name);
  if (isDemoMode()) return demoAdminCreateCategory(name);

  const admin = tryGetSupabaseAdmin();
  if (!admin) throw new AppError('server_config');

  const listCategories = async (): Promise<Category[]> => {
    const { data, error } = await admin
      .from('categories')
      .select('*')
      .order('sort_order', { ascending: true });
    if (error) writeFailed('createAdminCategory(read)', error);
    return asRows<Category>(data);
  };

  const findExisting = (rows: Category[]): Category | null =>
    rows.find(
      (category) => normalizeWhitespace(category.name_id).toLowerCase() === name.toLowerCase(),
    ) ?? null;

  let rows = await listCategories();
  const existing = findExisting(rows);
  if (existing) {
    if (existing.is_active) return existing;

    const { data, error } = await admin
      .from('categories')
      .update({ is_active: true, updated_at: new Date().toISOString() })
      .eq('id', existing.id)
      .select('*')
      .single();
    if (error) writeFailed('createAdminCategory(reactivate)', error);
    return asRow<Category>(data) ?? { ...existing, is_active: true };
  }

  const nextSortOrder = rows.reduce((max, category) => Math.max(max, category.sort_order), -1) + 1;
  const baseSlug = slugify(name) || 'kategori';
  let failure: { code?: string; message: string } | null = null;

  for (let attempt = 0; attempt < 4; attempt += 1) {
    let slug = baseSlug;
    let suffix = 2;
    while (rows.some((category) => category.slug === slug)) {
      slug = `${baseSlug}-${suffix}`;
      suffix += 1;
    }

    const { data, error } = await admin
      .from('categories')
      .insert({
        slug,
        name_id: name,
        name_en: name,
        sort_order: nextSortOrder,
        is_active: true,
      })
      .select('*')
      .single();

    if (!error) {
      const category = asRow<Category>(data);
      if (!category) throw new AppError('conflict', { messageKey: 'admin.saveFailed' });
      return category;
    }

    failure = error;
    if (error.code !== '23505') break;

    // Another request may have created the same category (or the same slug)
    // between our read and our insert; re-read and reuse / retry.
    rows = await listCategories();
    const raced = findExisting(rows);
    if (raced) return raced;
  }

  writeFailed('createAdminCategory', failure ?? { message: 'unknown' });
  throw new AppError('conflict', { messageKey: 'admin.saveFailed' });
}

export interface AdminImageFile {
  contentType: ProductImageContentType;
  bytes: Uint8Array;
  alt?: string | null;
}

export interface AdminProductBundleFiles {
  /** Main product photos (max 3), first one becomes the cover. */
  productImages: AdminImageFile[];
  /** Variant photos, index-aligned with `input.variants` (max 3 each). */
  variantImages: AdminImageFile[][];
}

/**
 * Parent pricing rule: with variants the main price/stock boxes are ignored and
 * the parent row follows the variants (cheapest price, summed stock, smallest
 * minimum order, cheapest variant's compare price) so `place_order()`'s product
 * stock pool always covers every variant.
 */
function deriveBundlePricing(
  product: AdminProductCreateInput,
  variants: AdminProductBundleInput['variants'],
  details: boolean,
): { price: number; compareAtPrice: number | null; stock: number; minOrder: number } {
  if (variants.length === 0) {
    return {
      price: product.price,
      compareAtPrice: product.compareAtPrice ?? null,
      stock: product.stock,
      minOrder: product.minOrder ?? 1,
    };
  }

  const effectivePrices = variants.map((variant) => variant.price ?? product.price);
  const price = Math.min(...effectivePrices);
  const cheapest = variants[effectivePrices.indexOf(price)];
  const cheapestCompare = cheapest?.comparePrice ?? null;
  const compareAtPrice =
    details && cheapestCompare !== null && cheapestCompare > price ? cheapestCompare : null;
  const stock = variants.reduce((total, variant) => total + variant.stock, 0);
  const minOrder = details
    ? Math.max(1, Math.min(...variants.map((variant) => variant.minOrder ?? 1)))
    : (product.minOrder ?? 1);

  return { price, compareAtPrice, stock, minOrder };
}

/**
 * Owner form submit: saves the main product, its photos, every variant and the
 * variant photos as ONE process.
 *
 * Supabase has no multi-statement transaction over REST, so safety comes from
 * ordering + compensation: every photo is uploaded first, then the rows are
 * written (product -> product photos -> all variants -> all variant photos).
 * If any write fails the product row is deleted (variants/photos cascade) and
 * the uploaded objects are removed, so a product is never left half-saved.
 * Demo mode applies the same all-or-nothing rule in memory.
 */
export async function createAdminProductBundle(
  input: AdminProductBundleInput,
  files: AdminProductBundleFiles,
): Promise<Product> {
  const variants = input.variants ?? [];
  const productImages = files.productImages ?? [];
  const variantImages = variants.map((_, index) => files.variantImages?.[index] ?? []);

  for (const list of [productImages, ...variantImages]) {
    if (list.length > PRODUCT_IMAGE_MAX_COUNT) {
      throw new AppError('invalid_request', {
        messageKey: 'admin.imageLimit',
        details: { count: String(PRODUCT_IMAGE_MAX_COUNT) },
      });
    }
    for (const image of list) {
      if (!isAllowedProductImageType(image.contentType)) {
        throw new AppError('invalid_request', { messageKey: 'admin.imageTypeInvalid' });
      }
    }
  }

  const details = await supportsVariantDetails();
  const pricing = deriveBundlePricing(input.product, variants, details);
  const variantInputs = variants.map((variant, index) => ({
    ...variant,
    nameEn: variant.nameEn ?? variant.nameId,
    sortOrder: index,
    minOrder: variant.minOrder ?? 1,
  }));

  if (isDemoMode()) {
    const dataUrl = (image: AdminImageFile): string =>
      `data:${image.contentType};base64,${Buffer.from(image.bytes).toString('base64')}`;
    return demoAdminCreateProductBundle(
      {
        ...input.product,
        nameEn: input.product.nameEn ?? input.product.nameId,
        ...pricing,
      },
      variantInputs.map((variant) => ({
        nameId: variant.nameId,
        nameEn: variant.nameEn,
        sku: variant.sku,
        colorHex: variant.colorHex ?? null,
        price: variant.price ?? null,
        comparePrice: variant.comparePrice ?? null,
        stock: variant.stock,
        minOrder: variant.minOrder,
        description: variant.description ?? null,
        sortOrder: variant.sortOrder,
        isActive: variant.isActive ?? true,
      })),
      productImages.map(dataUrl),
      variantImages.map((list) => list.map(dataUrl)),
    );
  }

  const admin = tryGetSupabaseAdmin();
  if (!admin) throw new AppError('server_config');

  if (variants.length > 0 && !(await supportsProductVariants())) {
    variantSchemaMissing();
  }
  const merchandising = await supportsProductMerchandising();

  const { data: category, error: categoryError } = await admin
    .from('categories')
    .select('id')
    .eq('id', input.product.categoryId)
    .maybeSingle<{ id: string }>();
  if (categoryError) writeFailed('createAdminProductBundle(read category)', categoryError);
  if (!category) throw new AppError('not_found', { messageKey: 'admin.categoryNotFound' });

  const baseSlug = slugify(input.product.nameEn || input.product.nameId) || 'produk';
  const { data: existingSlugs, error: slugError } = await admin
    .from('products')
    .select('slug')
    .like('slug', `${baseSlug}%`);
  if (slugError) writeFailed('createAdminProductBundle(read slugs)', slugError);
  const takenSlugs = new Set(asRows<{ slug: string }>(existingSlugs).map((row) => row.slug));
  let slug = baseSlug;
  let slugSuffix = 2;
  while (takenSlugs.has(slug)) {
    slug = `${baseSlug}-${slugSuffix}`;
    slugSuffix += 1;
  }

  const productId = randomUUID();
  const variantIds = variants.map(() => randomUUID());
  const bucket = admin.storage.from(PRODUCT_IMAGE_BUCKET);
  const uploadedPaths: string[] = [];

  const upload = async (path: string, file: AdminImageFile): Promise<string> => {
    const { error } = await bucket.upload(path, Buffer.from(file.bytes), {
      contentType: file.contentType,
      cacheControl: '31536000',
      upsert: false,
    });
    if (error) {
      console.error('[admin] createAdminProductBundle(upload) failed:', error.message);
      throw new AppError('server_config', { messageKey: 'admin.imageUploadFailed' });
    }
    uploadedPaths.push(path);
    return bucket.getPublicUrl(path).data.publicUrl;
  };

  try {
    const productImageUrls: string[] = [];
    for (const image of productImages) {
      const extension = productImageExtension(image.contentType);
      const path = `${productId}/${Date.now()}-${randomUUID()}.${extension}`;
      productImageUrls.push(await upload(path, image));
    }

    const variantImageUrls: string[][] = [];
    for (let index = 0; index < variants.length; index += 1) {
      const urls: string[] = [];
      for (const image of variantImages[index]) {
        const extension = productImageExtension(image.contentType);
        const path = `variants/${variantIds[index]}/${Date.now()}-${randomUUID()}.${extension}`;
        urls.push(await upload(path, image));
      }
      variantImageUrls.push(urls);
    }
    const explicitProductSku = input.product.sku;
    const skuSource = `${input.product.brand ?? ''} ${input.product.nameEn || input.product.nameId}`;
    const maxAttempts = explicitProductSku ? 1 : 4;
    let failure: { code?: string; message: string } | null = null;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const productSku = explicitProductSku ?? autoProductSku(skuSource);
      const productRow: Record<string, unknown> = {
        id: productId,
        category_id: input.product.categoryId,
        sku: productSku,
        slug,
        name_id: input.product.nameId,
        name_en: input.product.nameEn ?? input.product.nameId,
        description_id: input.product.descriptionId?.trim() || null,
        description_en: input.product.descriptionEn?.trim() || null,
        price: pricing.price,
        compare_at_price: pricing.compareAtPrice,
        unit: input.product.unit,
        stock: pricing.stock,
        min_order: pricing.minOrder,
        brand: input.product.brand?.trim() || null,
        is_active: input.product.isActive ?? true,
        is_featured: input.product.isFeatured ?? false,
      };
      if (merchandising) {
        productRow.cost_price = input.product.costPrice ?? null;
        productRow.price_unit = input.product.priceUnit ?? null;
        productRow.stock_unit = input.product.stockUnit ?? null;
        productRow.low_stock_threshold = input.product.lowStockThreshold ?? 10;
        productRow.material_type = input.product.materialType?.trim() || null;
        productRow.is_visible = input.product.isVisible ?? true;
      }

      const { error: productError } = await admin.from('products').insert(productRow);
      if (productError) {
        failure = productError;
        // Only regenerate when the clash is on the auto-generated SKU.
        if (productError.code === '23505' && !explicitProductSku) continue;
        break;
      }

      try {
        if (productImageUrls.length > 0) {
          const { error } = await admin.from('product_images').insert(
            productImageUrls.map((url, index) => ({
              product_id: productId,
              url,
              alt: productImages[index]?.alt?.trim() || input.product.nameId,
              sort_order: index,
              is_primary: index === 0,
            })),
          );
          if (error) throw error;
        }

        // Generated variant SKUs inside one bundle must not collide with each other.
        const usedSkus = new Set<string>();
        const variantRows = variantInputs.map((variant, index) => {
          let sku = variant.sku;
          if (!sku) {
            const base = autoVariantSku(productSku, variant.nameId);
            sku = base;
            let suffix = 2;
            while (usedSkus.has(sku)) {
              sku = `${base}-${suffix}`.slice(0, 40);
              suffix += 1;
            }
          }
          usedSkus.add(sku);
          return {
            id: variantIds[index],
            product_id: productId,
            name_id: variant.nameId,
            name_en: variant.nameEn,
            sku,
            color_hex: variant.colorHex ?? null,
            price: variant.price ?? pricing.price,
            stock: variant.stock,
            sort_order: index,
            is_active: variant.isActive ?? true,
            ...(details
              ? {
                  description: variant.description?.trim() || null,
                  compare_price: variant.comparePrice ?? null,
                  min_order: variant.minOrder,
                }
              : {}),
          };
        });

        if (variantRows.length > 0) {
          const { error } = await admin.from('product_variants').insert(variantRows);
          if (error) throw error;
        }
        const variantImageRows = variantImageUrls.flatMap((urls, index) =>
          urls.map((url, imageIndex) => ({
            variant_id: variantIds[index],
            url,
            alt: variantInputs[index]?.nameId,
            sort_order: imageIndex,
            is_primary: imageIndex === 0,
          })),
        );
        if (variantImageRows.length > 0) {
          const { error } = await admin.from('variant_images').insert(variantImageRows);
          if (error) throw error;
        }
      } catch (childError) {
        const child = childError as { code?: string; message?: string };
        failure = {
          code: child.code,
          message:
            typeof child.message === 'string' ? child.message : errorMessage(childError),
        };
        // Drop the product row; variants and photos cascade with it.
        await admin.from('products').delete().eq('id', productId);
        const autoRetry = !explicitProductSku && failure.code === '23505';
        if (autoRetry) continue;
        break;
      }

      const { data, error: readError } = await admin
        .from('products')
        .select(await productSelect())
        .eq('id', productId)
        .single();
      if (readError) {
        console.error('[admin] createAdminProductBundle(read back) failed:', readError.message);
        throw new AppError('conflict', { messageKey: 'admin.saveFailed' });
      }
      const product = asRow<Product>(data);
      if (!product) throw new AppError('conflict', { messageKey: 'admin.saveFailed' });
      return product;
    }

    if (failure?.code === '23505') {
      const message = failure.message.toLowerCase();
      const messageKey = message.includes('sku')
        ? message.includes('variant')
          ? 'admin.variantSkuExists'
          : 'admin.skuExists'
        : message.includes('name')
          ? 'admin.variantNameExists'
          : 'admin.saveFailed';
      throw new AppError('conflict', { messageKey });
    }
    writeFailed('createAdminProductBundle', failure ?? { message: 'unknown' });
    throw new AppError('conflict', { messageKey: 'admin.saveFailed' });
  } catch (error) {
    // All-or-nothing: remove uploaded objects and any partially saved product.
    if (uploadedPaths.length > 0) {
      try {
        await bucket.remove(uploadedPaths);
      } catch (cleanupError) {
        console.error(
          '[admin] createAdminProductBundle(cleanup storage) failed:',
          errorMessage(cleanupError),
        );
      }
    }
    await admin.from('products').delete().eq('id', productId);
    throw error;
  }
}

const VARIANT_SELECT = '*, variant_images(*)';

/**
 * Keeps the parent product in step with its variants so the storefront, the
 * catalogue card and `place_order()` (which checks the product stock pool) stay
 * consistent without the owner maintaining two sets of numbers:
 *
 *   stock            = sum of every variant's stock
 *   price            = cheapest explicit variant price
 *   min_order        = smallest variant minimum order
 *   compare_at_price = strike-through price of the cheapest variant, when higher
 *
 * Runs only while the product still has variants; deleting the last one leaves
 * the main product row untouched.
 */
async function syncProductFromVariants(
  admin: SupabaseClient,
  productId: string,
): Promise<void> {
  const details = await supportsVariantDetails();
  const variantColumns = details
    ? 'price, compare_price, stock, min_order, is_active'
    : 'price, stock, is_active';

  const [{ data: variantRows, error: variantError }, { data: productRow, error: productError }] =
    await Promise.all([
      admin.from('product_variants').select(variantColumns).eq('product_id', productId),
      admin
        .from('products')
        .select('id, price, compare_at_price, min_order')
        .eq('id', productId)
        .maybeSingle(),
    ]);

  if (variantError) writeFailed('syncProductFromVariants(read variants)', variantError);
  if (productError) writeFailed('syncProductFromVariants(read product)', productError);

  const product = asRow<{
    id: string;
    price: number | string;
    compare_at_price: number | string | null;
    min_order: number;
  }>(productRow);
  if (!product) return;

  const variants = asRows<{
    price: number | string | null;
    compare_price?: number | string | null;
    stock: number | string;
    min_order?: number;
    is_active?: boolean;
  }>(variantRows);
  if (variants.length === 0) return;

  // Deactivated variants stay in the database (so the owner can reactivate
  // them later) but must not count towards the product's price or stock pool.
  const activeVariants = variants.filter((variant) => variant.is_active !== false);
  if (activeVariants.length === 0) {
    const { error: hideError } = await admin
      .from('products')
      .update({ stock: 0, updated_at: new Date().toISOString() })
      .eq('id', productId);
    if (hideError) writeFailed('syncProductFromVariants(hide product)', hideError);
    return;
  }

  const currentPrice = Number(product.price);
  const effectivePrices = activeVariants.map((variant) =>
    variant.price === null || variant.price === undefined ? currentPrice : Number(variant.price),
  );
  const price = Math.min(...effectivePrices);
  const stock = activeVariants.reduce((total, variant) => total + Number(variant.stock), 0);
  const minOrder = details
    ? Math.max(1, Math.min(...activeVariants.map((variant) => Number(variant.min_order ?? 1))))
    : Math.max(1, Number(product.min_order));

  const cheapestIndex = effectivePrices.indexOf(price);
  const cheapestCompare = activeVariants[cheapestIndex]?.compare_price;

  let compareAtPrice =
    product.compare_at_price === null ? null : Number(product.compare_at_price);
  if (details && cheapestCompare !== null && cheapestCompare !== undefined) {
    const candidate = Number(cheapestCompare);
    if (candidate > price) compareAtPrice = candidate;
  }
  if (compareAtPrice !== null && compareAtPrice < price) compareAtPrice = null;

  const update: Record<string, unknown> = {
    price,
    stock,
    compare_at_price: compareAtPrice,
    updated_at: new Date().toISOString(),
  };
  if (details) update.min_order = minOrder;

  const { error: updateError } = await admin.from('products').update(update).eq('id', productId);
  if (updateError) writeFailed('syncProductFromVariants(update product)', updateError);
}

/** Owner panel: adds a colour option to an existing product. */
export async function createAdminVariant(
  input: AdminVariantCreateInput,
): Promise<ProductVariant> {
  if (isDemoMode()) return demoAdminCreateVariant(input);

  const admin = tryGetSupabaseAdmin();
  if (!admin) throw new AppError('server_config');
  if (!(await supportsProductVariants())) variantSchemaMissing();

  const { data: product, error: productError } = await admin
    .from('products')
    .select('id, sku, price')
    .eq('id', input.productId)
    .maybeSingle<{ id: string; sku: string; price: number | string }>();

  if (productError) writeFailed('createAdminVariant(read product)', productError);
  if (!product) throw new AppError('product_not_found');

  const effectivePrice =
    input.price === null || input.price === undefined ? Number(product.price) : input.price;
  if (
    input.comparePrice !== null &&
    input.comparePrice !== undefined &&
    input.comparePrice < effectivePrice
  ) {
    throw new AppError('invalid_request', { messageKey: 'admin.comparePriceInvalid' });
  }

  const details = await supportsVariantDetails();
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
        // Owner forms are Indonesian-only: mirror the name into the English column.
        name_en: input.nameEn ?? input.nameId,
        sku,
        color_hex: input.colorHex ?? null,
        price: input.price ?? null,
        stock: input.stock,
        sort_order: input.sortOrder ?? 0,
        is_active: input.isActive ?? true,
        ...(details
          ? {
              description: input.description?.trim() || null,
              compare_price: input.comparePrice ?? null,
              min_order: input.minOrder ?? 1,
            }
          : {}),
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
    if (isMissingSchemaError(failure)) variantSchemaMissing();
    if (failure?.code === '23505') {
      const messageKey = failure.message.includes('sku')
        ? 'admin.variantSkuExists'
        : 'admin.variantNameExists';
      throw new AppError('conflict', { messageKey });
    }
    writeFailed('createAdminVariant', failure ?? { message: 'unknown' });
    throw new AppError('conflict', { messageKey: 'admin.saveFailed' });
  }

  await syncProductFromVariants(admin, input.productId);
  return variant;
}

/** Owner panel: renames, reprices, restocks, or hides a colour option. */
export async function updateAdminVariant(
  input: AdminVariantUpdateInput,
): Promise<ProductVariant> {
  if (isDemoMode()) return demoAdminUpdateVariant(input);

  const admin = tryGetSupabaseAdmin();
  if (!admin) throw new AppError('server_config');
  if (!(await supportsProductVariants())) variantSchemaMissing();

  const details = await supportsVariantDetails();
  const currentColumns = details
    ? 'id, product_id, price, compare_price'
    : 'id, product_id, price';

  const { data: currentRow, error: readError } = await admin
    .from('product_variants')
    .select(currentColumns)
    .eq('id', input.variantId)
    .maybeSingle();

  if (isMissingSchemaError(readError)) variantSchemaMissing();
  if (readError) writeFailed('updateAdminVariant(read)', readError);
  const current = asRow<{
    id: string;
    product_id: string;
    price: number | string | null;
    compare_price?: number | string | null;
  }>(currentRow);
  if (!current) throw new AppError('not_found', { messageKey: 'admin.variantNotFound' });

  const nextPrice =
    input.price !== undefined
      ? input.price
      : current.price === null || current.price === undefined
        ? null
        : Number(current.price);
  const nextCompare =
    input.comparePrice !== undefined
      ? input.comparePrice
      : current.compare_price === null || current.compare_price === undefined
        ? null
        : Number(current.compare_price);

  if (nextCompare !== null && nextPrice !== null && nextCompare < nextPrice) {
    throw new AppError('invalid_request', { messageKey: 'admin.comparePriceInvalid' });
  }

  const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (input.nameId !== undefined) {
    update.name_id = input.nameId;
    // Owner forms are Indonesian-only: keep the English mirror in sync.
    if (input.nameEn === undefined) update.name_en = input.nameId;
  }
  if (input.nameEn !== undefined) update.name_en = input.nameEn;
  if (input.sku !== undefined) update.sku = input.sku;
  if (input.colorHex !== undefined) update.color_hex = input.colorHex;
  if (input.price !== undefined) update.price = input.price;
  if (input.stock !== undefined) update.stock = input.stock;
  if (input.sortOrder !== undefined) update.sort_order = input.sortOrder;
  if (input.isActive !== undefined) update.is_active = input.isActive;
  if (details) {
    if (input.description !== undefined) update.description = input.description?.trim() || null;
    if (input.comparePrice !== undefined) update.compare_price = input.comparePrice;
    if (input.minOrder !== undefined) update.min_order = input.minOrder;
  }

  const { data, error } = await admin
    .from('product_variants')
    .update(update)
    .eq('id', input.variantId)
    .select(VARIANT_SELECT)
    .maybeSingle();

  if (error) {
    if (isMissingSchemaError(error)) variantSchemaMissing();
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

  await syncProductFromVariants(admin, current.product_id);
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
  if (!(await supportsProductVariants())) variantSchemaMissing();

  const { data, error } = await admin
    .from('product_variants')
    .delete()
    .eq('id', variantId)
    .select('id, product_id')
    .maybeSingle<{ id: string; product_id: string }>();

  if (isMissingSchemaError(error)) variantSchemaMissing();
  if (error) writeFailed('deleteAdminVariant', error);
  if (!data) throw new AppError('not_found', { messageKey: 'admin.variantNotFound' });

  await syncProductFromVariants(admin, data.product_id);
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
  if (!(await supportsProductVariants())) variantSchemaMissing();

  const { data: variant, error: variantError } = await admin
    .from('product_variants')
    .select('id, name_id')
    .eq('id', input.variantId)
    .maybeSingle<{ id: string; name_id: string }>();

  if (isMissingSchemaError(variantError)) variantSchemaMissing();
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
  if (!(await supportsProductVariants())) variantSchemaMissing();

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

  if (isMissingSchemaError(readError)) variantSchemaMissing();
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
  if (!(await supportsProductVariants())) variantSchemaMissing();

  const { data: image, error: readError } = await admin
    .from('variant_images')
    .select('id')
    .eq('id', imageId)
    .eq('variant_id', variantId)
    .maybeSingle<{ id: string }>();

  if (isMissingSchemaError(readError)) variantSchemaMissing();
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
