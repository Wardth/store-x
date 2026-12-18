import { storeConfig } from '@/config/store-config';
import { DEMO_OTP_CODE } from '@/lib/demo/mode';
import {
  DEMO_CATEGORIES,
  DEMO_DELIVERY_SETTINGS,
  DEMO_DELIVERY_TIME_SLOTS,
  DEMO_PRODUCTS,
  DEMO_PROMOS,
  DEMO_SHIPPING_VEHICLES,
} from '@/lib/demo/seed-data';
import { AppError } from '@/lib/errors';
import { PRODUCT_IMAGE_MAX_COUNT } from '@/lib/product-images';
import { getLineImage, getVariantPrice } from '@/lib/product';
import { autoProductSku, autoVariantSku } from '@/lib/sku';
import { clamp, normalizeWhitespace, slugify } from '@/lib/utils';
import type {
  Address,
  Cart,
  CartItem,
  Category,
  DeliverySettings,
  DeliveryTimeSlot,
  DiscountType,
  Order,
  OrderItem,
  Product,
  ProductImage,
  ProductUnit,
  ProductVariant,
  Profile,
  PromoCode,
  QuoteResult,
  ShippingVehicle,
  UserRole,
  VariantImage,
} from '@/types';

/**
 * In-memory backend for DEMO_MODE.
 *
 * Business rules mirror `supabase/migrations/0002_functions.sql` and
 * `0008_product_variants.sql`:
 *   quote_cart()          -> demoQuote()
 *   place_order()         -> demoPlaceOrder()
 *   restore_order_stock() -> demoCancelOrder()
 * State lives on globalThis so it survives Next.js hot reloads, and it is
 * intentionally volatile: a server restart resets the demo store.
 */

interface DemoCartItemRow {
  id: string;
  cartId: string;
  productId: string;
  /** Null for products without colour options. */
  variantId: string | null;
  quantity: number;
  createdAt: string;
  updatedAt: string;
}

interface DemoSessionRow {
  id: string;
  profileId: string;
  tokenHash: string;
  expiresAt: string;
  revokedAt: string | null;
}

interface DemoOtpRow {
  id: string;
  phone: string;
  fullName: string;
  code: string;
  attempts: number;
  expiresAt: string;
  consumedAt: string | null;
  createdAt: string;
}

interface DemoRedemption {
  promoId: string;
  profileId: string;
  orderId: string;
}

interface DemoState {
  categories: Category[];
  products: Map<string, Product>;
  promos: Map<string, PromoCode>;
  profiles: Map<string, Profile>;
  sessions: Map<string, DemoSessionRow>;
  otps: Map<string, DemoOtpRow>;
  carts: Map<string, string>;
  cartItems: DemoCartItemRow[];
  addresses: Address[];
  orders: Order[];
  shippingVehicles: Map<string, ShippingVehicle>;
  deliverySettings: DeliverySettings;
  deliveryTimeSlots: Map<string, DeliveryTimeSlot>;
  redemptions: DemoRedemption[];
  /** Demo-only counter used by the payment status simulator (2nd check pays). */
  paymentChecks: Map<string, number>;
  sequence: number;
  orderSequence: number;
}

const globalForDemo = globalThis as typeof globalThis & { __sinarDeboraDemo?: DemoState };

/** Deep clones the nested variant collections so the seed module stays frozen. */
function cloneProduct(product: Product): Product {
  return {
    ...product,
    product_images: product.product_images?.map((image) => ({ ...image })),
    product_variants: product.product_variants?.map((variant) => ({
      ...variant,
      variant_images: variant.variant_images?.map((image) => ({ ...image })),
    })),
  };
}

function createState(): DemoState {
  return {
    categories: DEMO_CATEGORIES.map((category) => ({ ...category })),
    products: new Map(DEMO_PRODUCTS.map((product) => [product.id, cloneProduct(product)])),
    promos: new Map(DEMO_PROMOS.map((promo) => [promo.id, { ...promo }])),
    profiles: new Map(),
    sessions: new Map(),
    otps: new Map(),
    carts: new Map(),
    cartItems: [],
    addresses: [],
    orders: [],
    shippingVehicles: new Map(
      DEMO_SHIPPING_VEHICLES.map((vehicle) => [vehicle.id, { ...vehicle }]),
    ),
    deliverySettings: { ...DEMO_DELIVERY_SETTINGS },
    deliveryTimeSlots: new Map(
      DEMO_DELIVERY_TIME_SLOTS.map((slot) => [slot.id, { ...slot }]),
    ),
    redemptions: [],
    paymentChecks: new Map(),
    sequence: 0,
    // Mirrors `create sequence public.order_number_seq start 1000`.
    orderSequence: 1000,
  };
}

function db(): DemoState {
  if (!globalForDemo.__sinarDeboraDemo) {
    globalForDemo.__sinarDeboraDemo = createState();
  }

  // Hot reload can keep an older globalThis state alive after switching
  // branches. Backfill new collections instead of crashing on `undefined`.
  const state = globalForDemo.__sinarDeboraDemo;
  if (!state.shippingVehicles) {
    state.shippingVehicles = new Map(
      DEMO_SHIPPING_VEHICLES.map((vehicle) => [vehicle.id, { ...vehicle }]),
    );
  }
  if (!state.paymentChecks) {
    state.paymentChecks = new Map();
  }
  if (!state.deliverySettings) {
    state.deliverySettings = { ...DEMO_DELIVERY_SETTINGS };
  }
  if (!state.deliveryTimeSlots) {
    state.deliveryTimeSlots = new Map(
      DEMO_DELIVERY_TIME_SLOTS.map((slot) => [slot.id, { ...slot }]),
    );
  }
  return state;
}

function nowIso(): string {
  return new Date().toISOString();
}

function nextId(prefix: string): string {
  const state = db();
  state.sequence += 1;
  return `${prefix}-${String(state.sequence).padStart(6, '0')}`;
}

function findCategory(categoryId: string): Category | null {
  return db().categories.find((category) => category.id === categoryId) ?? null;
}

/** Mirrors the PostgREST embed `category:categories(*)`. */
function withCategory(product: Product): Product {
  return { ...product, category: findCategory(product.category_id) };
}

function activeProducts(): Product[] {
  // Mirrors the storefront query: active AND visible on the website (0009).
  return [...db().products.values()].filter(
    (product) => product.is_active && product.is_visible !== false,
  );
}

export interface DemoProductQuery {
  search?: string;
  categorySlug?: string;
  minPrice?: number | null;
  maxPrice?: number | null;
  sort?: 'newest' | 'price_asc' | 'price_desc' | 'popular' | 'name_asc';
  page?: number;
  pageSize?: number;
  featuredOnly?: boolean;
}

export interface DemoProductListResult {
  products: Product[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  available: boolean;
}

export function demoGetCategories(): Category[] {
  return [...db().categories]
    .filter((category) => category.is_active)
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((category) => ({ ...category }));
}

export function demoGetCategoryBySlug(slug: string): Category | null {
  const category = db().categories.find((item) => item.slug === slug && item.is_active);
  return category ? { ...category } : null;
}

/**
 * Owner form: inline category creation. Mirrors `POST /api/admin/categories`
 * and the unique `categories_name_ci_key` index (0011): an existing category
 * with the same name in any letter case/whitespace is reused, never duplicated.
 */
export function demoAdminCreateCategory(name: string): Category {
  const state = db();
  const cleaned = normalizeWhitespace(name);
  const needle = cleaned.toLowerCase();
  const existing = state.categories.find(
    (category) => normalizeWhitespace(category.name_id).toLowerCase() === needle,
  );
  if (existing) {
    if (!existing.is_active) existing.is_active = true;
    return { ...existing };
  }

  const baseSlug = slugify(cleaned) || 'kategori';
  let slug = baseSlug;
  let suffix = 2;
  while (state.categories.some((category) => category.slug === slug)) {
    slug = `${baseSlug}-${suffix}`;
    suffix += 1;
  }

  const category: Category = {
    id: nextId('cat'),
    slug,
    name_id: cleaned,
    name_en: cleaned,
    description_id: null,
    description_en: null,
    icon: null,
    sort_order: state.categories.reduce((max, item) => Math.max(max, item.sort_order), -1) + 1,
    is_active: true,
  };
  state.categories.push(category);
  return { ...category };
}

export function demoGetProducts(query: DemoProductQuery = {}): DemoProductListResult {
  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(48, Math.max(1, query.pageSize ?? 12));

  let rows = activeProducts();

  if (query.categorySlug) {
    const category = demoGetCategoryBySlug(query.categorySlug);
    if (!category) {
      return { products: [], total: 0, page, pageSize, totalPages: 0, available: true };
    }
    rows = rows.filter((product) => product.category_id === category.id);
  }

  if (query.featuredOnly) {
    rows = rows.filter((product) => product.is_featured);
  }

  const search = (query.search ?? '').trim().toLowerCase();
  if (search) {
    rows = rows.filter((product) =>
      [product.name_id, product.name_en, product.sku, product.brand ?? ''].some((field) =>
        field.toLowerCase().includes(search),
      ),
    );
  }

  const minPrice = typeof query.minPrice === 'number' ? query.minPrice : null;
  const maxPrice = typeof query.maxPrice === 'number' ? query.maxPrice : null;
  if (minPrice !== null) rows = rows.filter((product) => product.price >= minPrice);
  if (maxPrice !== null) rows = rows.filter((product) => product.price <= maxPrice);

  const sort = query.sort ?? 'newest';
  rows = [...rows].sort((a, b) => {
    switch (sort) {
      case 'price_asc':
        return a.price - b.price;
      case 'price_desc':
        return b.price - a.price;
      case 'popular':
        return b.sold_count - a.sold_count;
      case 'name_asc':
        return a.name_id.localeCompare(b.name_id);
      case 'newest':
      default:
        return b.created_at.localeCompare(a.created_at);
    }
  });

  const total = rows.length;
  const from = (page - 1) * pageSize;

  return {
    products: rows.slice(from, from + pageSize).map(withCategory),
    total,
    page,
    pageSize,
    totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
    available: true,
  };
}

export function demoGetProductBySlug(slug: string): Product | null {
  const product = activeProducts().find((item) => item.slug === slug);
  return product ? withCategory(product) : null;
}

export function demoGetBestSellers(limit = 8): Product[] {
  return [...activeProducts()]
    .filter((product) => product.stock > 0)
    .sort((a, b) => b.sold_count - a.sold_count || b.created_at.localeCompare(a.created_at))
    .slice(0, limit)
    .map(withCategory);
}

export function demoGetNewestProducts(limit = 8): Product[] {
  return [...activeProducts()]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, limit)
    .map(withCategory);
}

export function demoGetRelatedProducts(
  categoryId: string,
  excludeProductId: string,
  limit = 4,
): Product[] {
  return activeProducts()
    .filter((product) => product.category_id === categoryId && product.id !== excludeProductId)
    .sort((a, b) => b.sold_count - a.sold_count)
    .slice(0, limit)
    .map(withCategory);
}

export interface DemoAdminProductQuery {
  search?: string;
}

/** Owner catalogue view: includes hidden products and is sorted by name. */
export function demoAdminListProducts(query: DemoAdminProductQuery = {}): Product[] {
  const search = (query.search ?? '').trim().toLowerCase();

  return [...db().products.values()]
    .filter((product) =>
      search
        ? [product.name_id, product.name_en, product.sku, product.brand ?? ''].some((field) =>
            field.toLowerCase().includes(search),
          )
        : true,
    )
    .sort((a, b) => a.name_id.localeCompare(b.name_id))
    .map(withCategory);
}

/** Owner panel: reads one product (mirrors `getAdminProduct`). */
export function demoAdminGetProduct(productId: string): Product | null {
  const product = db().products.get(productId);
  return product ? withCategory(product) : null;
}

export interface DemoAdminProductPatch {
  categoryId?: string;
  sku?: string;
  nameId?: string;
  nameEn?: string;
  descriptionId?: string | null;
  descriptionEn?: string | null;
  brand?: string | null;
  unit?: ProductUnit;
  price?: number;
  compareAtPrice?: number | null;
  costPrice?: number | null;
  stock?: number;
  minOrder?: number;
  lowStockThreshold?: number;
  priceUnit?: ProductUnit | null;
  stockUnit?: ProductUnit | null;
  materialType?: string | null;
  isActive?: boolean;
  isVisible?: boolean;
  isFeatured?: boolean;
}

/** Mirrors an `update products set ...` from the owner panel. */
export function demoAdminUpdateProduct(
  productId: string,
  patch: DemoAdminProductPatch,
): Product {
  const product = db().products.get(productId);
  if (!product) throw new AppError('product_not_found');

  if (patch.categoryId !== undefined) {
    if (!findCategory(patch.categoryId)) {
      throw new AppError('not_found', { messageKey: 'admin.categoryNotFound' });
    }
    product.category_id = patch.categoryId;
  }
  if (patch.sku !== undefined) {
    if (
      [...db().products.values()].some(
        (item) => item.id !== productId && item.sku === patch.sku,
      )
    ) {
      throw new AppError('conflict', { messageKey: 'admin.skuExists' });
    }
    product.sku = patch.sku;
  }
  if (patch.nameId !== undefined) product.name_id = patch.nameId;
  if (patch.nameEn !== undefined) product.name_en = patch.nameEn;
  if (patch.descriptionId !== undefined) {
    product.description_id = patch.descriptionId?.trim() || null;
  }
  if (patch.descriptionEn !== undefined) {
    product.description_en = patch.descriptionEn?.trim() || null;
  }
  if (patch.brand !== undefined) product.brand = patch.brand?.trim() || null;
  if (patch.unit !== undefined) product.unit = patch.unit;
  if (patch.price !== undefined) product.price = patch.price;
  if (patch.compareAtPrice !== undefined) product.compare_at_price = patch.compareAtPrice;
  if (patch.costPrice !== undefined) product.cost_price = patch.costPrice;
  if (patch.stock !== undefined) product.stock = patch.stock;
  if (patch.minOrder !== undefined) product.min_order = patch.minOrder;
  if (patch.lowStockThreshold !== undefined) {
    product.low_stock_threshold = patch.lowStockThreshold;
  }
  if (patch.priceUnit !== undefined) product.price_unit = patch.priceUnit;
  if (patch.stockUnit !== undefined) product.stock_unit = patch.stockUnit;
  if (patch.materialType !== undefined) {
    product.material_type = patch.materialType?.trim() || null;
  }
  if (patch.isActive !== undefined) product.is_active = patch.isActive;
  if (patch.isVisible !== undefined) product.is_visible = patch.isVisible;
  if (patch.isFeatured !== undefined) product.is_featured = patch.isFeatured;
  product.updated_at = nowIso();

  return withCategory(product);
}

function sortProductImages(images: ProductImage[]): ProductImage[] {
  return [...images].sort(
    (a, b) => Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order,
  );
}

export interface DemoAdminProductImageInput {
  productId: string;
  url: string;
  alt?: string;
  isPrimary?: boolean;
}

/** Owner panel photo upload (demo: stored as data URLs in memory). */
export function demoAdminAddProductImage(input: DemoAdminProductImageInput): ProductImage[] {
  const product = db().products.get(input.productId);
  if (!product) throw new AppError('product_not_found');

  const images = product.product_images ?? [];
  if (images.length >= PRODUCT_IMAGE_MAX_COUNT) {
    throw new AppError('invalid_request', {
      messageKey: 'admin.imageLimit',
      details: { count: String(PRODUCT_IMAGE_MAX_COUNT) },
    });
  }

  const makePrimary = Boolean(input.isPrimary) || images.length === 0;
  const nextImages = images.map((image) =>
    makePrimary ? { ...image, is_primary: false } : { ...image },
  );

  nextImages.push({
    id: nextId('img'),
    product_id: product.id,
    url: input.url,
    alt: input.alt?.trim() || product.name_id,
    sort_order: images.reduce((max, image) => Math.max(max, image.sort_order), -1) + 1,
    is_primary: makePrimary,
  });

  product.product_images = sortProductImages(nextImages);
  product.updated_at = nowIso();

  return product.product_images.map((image) => ({ ...image }));
}

export function demoAdminRemoveProductImage(
  productId: string,
  imageId: string,
): ProductImage[] {
  const product = db().products.get(productId);
  if (!product) throw new AppError('product_not_found');

  const images = product.product_images ?? [];
  const target = images.find((image) => image.id === imageId);
  if (!target) throw new AppError('not_found', { messageKey: 'admin.imageNotFound' });

  let remaining = images
    .filter((image) => image.id !== imageId)
    .map((image) => ({ ...image }));

  if (target.is_primary && remaining.length > 0) {
    const nextPrimary = [...remaining].sort((a, b) => a.sort_order - b.sort_order)[0];
    remaining = remaining.map((image) => ({
      ...image,
      is_primary: image.id === nextPrimary.id,
    }));
  }

  product.product_images = sortProductImages(remaining);
  product.updated_at = nowIso();

  return product.product_images.map((image) => ({ ...image }));
}

export function demoAdminSetPrimaryProductImage(
  productId: string,
  imageId: string,
): ProductImage[] {
  const product = db().products.get(productId);
  if (!product) throw new AppError('product_not_found');

  const images = product.product_images ?? [];
  if (!images.some((image) => image.id === imageId)) {
    throw new AppError('not_found', { messageKey: 'admin.imageNotFound' });
  }

  product.product_images = sortProductImages(
    images.map((image) => ({ ...image, is_primary: image.id === imageId })),
  );
  product.updated_at = nowIso();

  return product.product_images.map((image) => ({ ...image }));
}

export interface DemoAdminProductCreateInput {
  categoryId: string;
  /** Optional: blank → generated SKU (mirrors the server service). */
  sku?: string;
  nameId: string;
  /** Optional (owner forms are Indonesian-only): mirrors `nameId` when omitted. */
  nameEn?: string;
  descriptionId?: string | null;
  descriptionEn?: string | null;
  price: number;
  compareAtPrice?: number | null;
  costPrice?: number | null;
  unit: ProductUnit;
  priceUnit?: ProductUnit | null;
  stockUnit?: ProductUnit | null;
  stock: number;
  minOrder?: number;
  lowStockThreshold?: number;
  materialType?: string | null;
  brand?: string | null;
  isActive?: boolean;
  isVisible?: boolean;
  isFeatured?: boolean;
}

/** Mirrors `insert into products` from the owner panel. */
export function demoAdminCreateProduct(input: DemoAdminProductCreateInput): Product {
  const state = db();
  const category = findCategory(input.categoryId);
  if (!category) throw new AppError('not_found', { messageKey: 'admin.categoryNotFound' });

  const skuSource = `${input.brand ?? ''} ${input.nameEn || input.nameId}`;
  const nameEn = input.nameEn ?? input.nameId;
  let sku = input.sku;
  if (sku) {
    if ([...state.products.values()].some((product) => product.sku === sku)) {
      throw new AppError('conflict', { messageKey: 'admin.skuExists' });
    }
  } else {
    sku = autoProductSku(skuSource);
    while ([...state.products.values()].some((product) => product.sku === sku)) {
      sku = autoProductSku(skuSource);
    }
  }

  const baseSlug = slugify(input.nameEn || input.nameId) || 'produk';
  let slug = baseSlug;
  let suffix = 2;
  while ([...state.products.values()].some((product) => product.slug === slug)) {
    slug = `${baseSlug}-${suffix}`;
    suffix += 1;
  }

  const timestamp = nowIso();
  const product: Product = {
    id: nextId('prd'),
    category_id: category.id,
    sku,
    slug,
    name_id: input.nameId,
    name_en: nameEn,
    description_id: input.descriptionId ?? null,
    description_en: input.descriptionEn ?? null,
    price: input.price,
    compare_at_price: input.compareAtPrice ?? null,
    cost_price: input.costPrice ?? null,
    unit: input.unit,
    price_unit: input.priceUnit ?? null,
    stock_unit: input.stockUnit ?? null,
    stock: input.stock,
    min_order: input.minOrder ?? 1,
    low_stock_threshold: input.lowStockThreshold ?? 10,
    material_type: input.materialType?.trim() || null,
    brand: input.brand ?? null,
    is_active: input.isActive ?? true,
    is_visible: input.isVisible ?? true,
    is_featured: input.isFeatured ?? false,
    sold_count: 0,
    created_at: timestamp,
    updated_at: timestamp,
    product_images: [],
    product_variants: [],
  };

  state.products.set(product.id, product);
  return withCategory(product);
}

function locateVariant(variantId: string): { product: Product; variant: ProductVariant } {
  for (const product of db().products.values()) {
    const variant = findVariant(product, variantId);
    if (variant) return { product, variant };
  }
  throw new AppError('not_found', { messageKey: 'admin.variantNotFound' });
}

function sortVariantImages(images: VariantImage[]): VariantImage[] {
  return [...images].sort(
    (a, b) => Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order,
  );
}

function variantSkuTaken(sku: string, ignoreVariantId?: string): boolean {
  for (const product of db().products.values()) {
    const clash = (product.product_variants ?? []).some(
      (variant) => variant.sku === sku && variant.id !== ignoreVariantId,
    );
    if (clash) return true;
  }
  return false;
}

function variantNameTaken(product: Product, nameId: string, ignoreVariantId?: string): boolean {
  const needle = nameId.trim().toLowerCase();
  return (product.product_variants ?? []).some(
    (variant) => variant.id !== ignoreVariantId && variant.name_id.trim().toLowerCase() === needle,
  );
}

/**
 * Mirrors `syncProductFromVariants()` in admin.service.ts: keeps the parent
 * stock pool, starting price, minimum order and compare price in step with the
 * variants so cart, checkout and catalogue cards stay consistent.
 */
function syncDemoProductVariants(product: Product): void {
  const variants = product.product_variants ?? [];
  if (variants.length === 0) return;

  // Deactivated variants stay saved but never contribute to the product pool;
  // when every variant is inactive the product has nothing left to sell.
  const activeVariants = variants.filter((variant) => variant.is_active);
  if (activeVariants.length === 0) {
    product.stock = 0;
    return;
  }

  const currentPrice = product.price;
  const effectivePrices = activeVariants.map((variant) => variant.price ?? currentPrice);
  const price = Math.min(...effectivePrices);

  product.price = price;
  product.stock = activeVariants.reduce((total, variant) => total + variant.stock, 0);
  product.min_order = Math.max(
    1,
    Math.min(...activeVariants.map((variant) => variant.min_order ?? 1)),
  );

  const cheapest = activeVariants[effectivePrices.indexOf(price)];
  let compareAtPrice = product.compare_at_price ?? null;
  if (
    cheapest?.compare_price !== null &&
    cheapest?.compare_price !== undefined &&
    cheapest.compare_price > price
  ) {
    compareAtPrice = cheapest.compare_price;
  }
  if (compareAtPrice !== null && compareAtPrice < price) compareAtPrice = null;
  product.compare_at_price = compareAtPrice;
}

export interface DemoAdminVariantCreateInput {
  productId: string;
  nameId: string;
  nameEn?: string;
  /** Optional: blank → `<product sku>-<colour>` (mirrors the server service). */
  sku?: string;
  colorHex?: string | null;
  price?: number | null;
  comparePrice?: number | null;
  stock: number;
  minOrder?: number;
  description?: string | null;
  sortOrder?: number;
  isActive?: boolean;
}

/** Mirrors `insert into product_variants` from the owner panel. */
export function demoAdminCreateVariant(input: DemoAdminVariantCreateInput): ProductVariant {
  const product = db().products.get(input.productId);
  if (!product) throw new AppError('product_not_found');

  if (variantNameTaken(product, input.nameId)) {
    throw new AppError('conflict', { messageKey: 'admin.variantNameExists' });
  }

  const effectivePrice = input.price ?? product.price;
  if (
    input.comparePrice !== null &&
    input.comparePrice !== undefined &&
    input.comparePrice < effectivePrice
  ) {
    throw new AppError('invalid_request', { messageKey: 'admin.comparePriceInvalid' });
  }

  let sku = input.sku;
  if (sku) {
    if (variantSkuTaken(sku)) {
      throw new AppError('conflict', { messageKey: 'admin.variantSkuExists' });
    }
  } else {
    sku = autoVariantSku(product.sku, input.nameId);
    let suffix = 2;
    const base = sku;
    while (variantSkuTaken(sku)) {
      sku = `${base}-${suffix}`.slice(0, 40);
      suffix += 1;
    }
  }

  const timestamp = nowIso();
  const variants = product.product_variants ?? [];
  const variant: ProductVariant = {
    id: nextId('var'),
    product_id: product.id,
    name_id: input.nameId,
    // Owner forms are Indonesian-only: mirror the name into the English column.
    name_en: input.nameEn ?? input.nameId,
    color_hex: input.colorHex ?? null,
    sku,
    price: input.price ?? null,
    compare_price: input.comparePrice ?? null,
    stock: input.stock,
    min_order: input.minOrder ?? 1,
    description: input.description?.trim() || null,
    is_active: input.isActive ?? true,
    sort_order:
      input.sortOrder ?? variants.reduce((max, item) => Math.max(max, item.sort_order), -1) + 1,
    created_at: timestamp,
    updated_at: timestamp,
    variant_images: [],
  };

  product.product_variants = [...variants, variant];
  syncDemoProductVariants(product);
  product.updated_at = timestamp;
  return { ...variant, variant_images: [] };
}

export interface DemoAdminProductBundleVariantInput
  extends Omit<DemoAdminVariantCreateInput, 'productId'> {}

/**
 * Single-process product creation: main product, its photos, every variant and
 * each variant's photos. If any step fails the product row is removed again
 * (variants and photos live inside it, so nothing is left half-saved).
 */
export function demoAdminCreateProductBundle(
  productInput: DemoAdminProductCreateInput,
  variants: DemoAdminProductBundleVariantInput[],
  productImageUrls: string[],
  variantImageUrls: string[][],
): Product {
  const state = db();
  const product = demoAdminCreateProduct(productInput);

  try {
    productImageUrls.forEach((url, index) => {
      demoAdminAddProductImage({ productId: product.id, url, isPrimary: index === 0 });
    });

    variants.forEach((variant, index) => {
      const created = demoAdminCreateVariant({ ...variant, productId: product.id });
      (variantImageUrls[index] ?? []).forEach((url, imageIndex) => {
        demoAdminAddVariantImage({
          variantId: created.id,
          url,
          isPrimary: imageIndex === 0,
        });
      });
    });

    const stored = state.products.get(product.id);
    if (!stored) throw new AppError('conflict', { messageKey: 'admin.saveFailed' });
    return withCategory(stored);
  } catch (error) {
    state.products.delete(product.id);
    throw error;
  }
}

export interface DemoAdminVariantUpdateInput {
  variantId: string;
  nameId?: string;
  nameEn?: string;
  sku?: string;
  colorHex?: string | null;
  price?: number | null;
  comparePrice?: number | null;
  stock?: number;
  minOrder?: number;
  description?: string | null;
  sortOrder?: number;
  isActive?: boolean;
}

export function demoAdminUpdateVariant(input: DemoAdminVariantUpdateInput): ProductVariant {
  const { product, variant } = locateVariant(input.variantId);
  const { variantId, ...patch } = input;

  if (patch.sku !== undefined && variantSkuTaken(patch.sku, variantId)) {
    throw new AppError('conflict', { messageKey: 'admin.variantSkuExists' });
  }
  if (patch.nameId !== undefined && variantNameTaken(product, patch.nameId, variantId)) {
    throw new AppError('conflict', { messageKey: 'admin.variantNameExists' });
  }

  const nextPrice = patch.price !== undefined ? patch.price : (variant.price ?? null);
  const nextCompare =
    patch.comparePrice !== undefined ? patch.comparePrice : (variant.compare_price ?? null);
  if (nextCompare !== null && nextPrice !== null && nextCompare < nextPrice) {
    throw new AppError('invalid_request', { messageKey: 'admin.comparePriceInvalid' });
  }

  if (patch.nameId !== undefined) {
    variant.name_id = patch.nameId;
    // Owner forms are Indonesian-only: keep the English mirror in sync.
    if (patch.nameEn === undefined) variant.name_en = patch.nameId;
  }
  if (patch.nameEn !== undefined) variant.name_en = patch.nameEn;
  if (patch.sku !== undefined) variant.sku = patch.sku;
  if (patch.colorHex !== undefined) variant.color_hex = patch.colorHex;
  if (patch.price !== undefined) variant.price = patch.price;
  if (patch.comparePrice !== undefined) variant.compare_price = patch.comparePrice;
  if (patch.stock !== undefined) variant.stock = patch.stock;
  if (patch.minOrder !== undefined) variant.min_order = patch.minOrder;
  if (patch.description !== undefined) variant.description = patch.description?.trim() || null;
  if (patch.sortOrder !== undefined) variant.sort_order = patch.sortOrder;
  if (patch.isActive !== undefined) variant.is_active = patch.isActive;

  const timestamp = nowIso();
  variant.updated_at = timestamp;
  syncDemoProductVariants(product);
  product.updated_at = timestamp;

  return { ...variant, variant_images: (variant.variant_images ?? []).map((image) => ({ ...image })) };
}

/** Mirrors `delete from product_variants` (cart lines cascade, orders keep snapshots). */
export function demoAdminDeleteVariant(variantId: string): void {
  const state = db();
  const { product } = locateVariant(variantId);

  product.product_variants = (product.product_variants ?? []).filter(
    (variant) => variant.id !== variantId,
  );
  syncDemoProductVariants(product);
  product.updated_at = nowIso();
  state.cartItems = state.cartItems.filter((row) => row.variantId !== variantId);
}

export interface DemoAdminVariantImageInput {
  variantId: string;
  url: string;
  alt?: string;
  isPrimary?: boolean;
}

/** Owner panel colour photo upload (demo: stored as data URLs in memory). */
export function demoAdminAddVariantImage(input: DemoAdminVariantImageInput): VariantImage[] {
  const { product, variant } = locateVariant(input.variantId);

  const images = variant.variant_images ?? [];
  if (images.length >= PRODUCT_IMAGE_MAX_COUNT) {
    throw new AppError('invalid_request', {
      messageKey: 'admin.imageLimit',
      details: { count: String(PRODUCT_IMAGE_MAX_COUNT) },
    });
  }

  const makePrimary = Boolean(input.isPrimary) || images.length === 0;
  const nextImages = images.map((image) =>
    makePrimary ? { ...image, is_primary: false } : { ...image },
  );

  nextImages.push({
    id: nextId('vimg'),
    variant_id: variant.id,
    url: input.url,
    alt: input.alt?.trim() || variant.name_id,
    sort_order: images.reduce((max, image) => Math.max(max, image.sort_order), -1) + 1,
    is_primary: makePrimary,
  });

  variant.variant_images = sortVariantImages(nextImages);
  variant.updated_at = nowIso();
  product.updated_at = nowIso();

  return variant.variant_images.map((image) => ({ ...image }));
}

export function demoAdminRemoveVariantImage(variantId: string, imageId: string): VariantImage[] {
  const { product, variant } = locateVariant(variantId);

  const images = variant.variant_images ?? [];
  const target = images.find((image) => image.id === imageId);
  if (!target) throw new AppError('not_found', { messageKey: 'admin.imageNotFound' });

  let remaining = images
    .filter((image) => image.id !== imageId)
    .map((image) => ({ ...image }));

  if (target.is_primary && remaining.length > 0) {
    const nextPrimary = [...remaining].sort((a, b) => a.sort_order - b.sort_order)[0];
    remaining = remaining.map((image) => ({
      ...image,
      is_primary: image.id === nextPrimary.id,
    }));
  }

  variant.variant_images = sortVariantImages(remaining);
  variant.updated_at = nowIso();
  product.updated_at = nowIso();

  return variant.variant_images.map((image) => ({ ...image }));
}

export function demoAdminSetPrimaryVariantImage(variantId: string, imageId: string): VariantImage[] {
  const { product, variant } = locateVariant(variantId);

  const images = variant.variant_images ?? [];
  if (!images.some((image) => image.id === imageId)) {
    throw new AppError('not_found', { messageKey: 'admin.imageNotFound' });
  }

  variant.variant_images = sortVariantImages(
    images.map((image) => ({ ...image, is_primary: image.id === imageId })),
  );
  variant.updated_at = nowIso();
  product.updated_at = nowIso();

  return variant.variant_images.map((image) => ({ ...image }));
}

export function demoGetActivePromos(limit = 6): PromoCode[] {
  const now = Date.now();
  return [...db().promos.values()]
    .filter(
      (promo) =>
        promo.is_active &&
        new Date(promo.starts_at).getTime() <= now &&
        new Date(promo.ends_at).getTime() >= now,
    )
    .sort((a, b) => a.ends_at.localeCompare(b.ends_at))
    .slice(0, limit)
    .map((promo) => ({ ...promo }));
}

export function demoAdminListPromos(): PromoCode[] {
  return [...db().promos.values()]
    .sort((a, b) => b.starts_at.localeCompare(a.starts_at))
    .map((promo) => ({ ...promo }));
}

export interface DemoAdminPromoInput {
  code: string;
  description: string | null;
  discountType: DiscountType;
  discountValue: number;
  minTransaction: number;
  maxDiscount: number | null;
  startsAt: string;
  endsAt: string;
  usageLimit: number | null;
  perUserLimit: number;
  isActive: boolean;
}

function assertDemoPromoWindow(startsAt: string, endsAt: string): void {
  if (new Date(endsAt).getTime() <= new Date(startsAt).getTime()) {
    throw new AppError('invalid_request', { messageKey: 'admin.dateRangeInvalid' });
  }
}

function assertDemoPromoCodeFree(code: string, ignoreId?: string): void {
  const taken = [...db().promos.values()].some(
    (promo) => promo.code === code && promo.id !== ignoreId,
  );
  if (taken) throw new AppError('conflict', { messageKey: 'admin.promoCodeExists' });
}

export function demoAdminCreatePromo(input: DemoAdminPromoInput): PromoCode {
  const code = input.code.trim().toUpperCase();
  assertDemoPromoCodeFree(code);
  assertDemoPromoWindow(input.startsAt, input.endsAt);

  const promo: PromoCode = {
    id: nextId('promo'),
    code,
    description_id: input.description,
    description_en: input.description,
    discount_type: input.discountType,
    discount_value: input.discountValue,
    min_transaction: input.minTransaction,
    max_discount: input.maxDiscount,
    starts_at: input.startsAt,
    ends_at: input.endsAt,
    usage_limit: input.usageLimit,
    per_user_limit: input.perUserLimit,
    scope: 'all',
    product_ids: [],
    category_ids: [],
    is_active: input.isActive,
    used_count: 0,
  };

  db().promos.set(promo.id, promo);
  return { ...promo };
}

/** Partial update for the owner panel: merges, then re-validates the window. */
export function demoAdminUpdatePromo(
  promoId: string,
  patch: Partial<DemoAdminPromoInput>,
): PromoCode {
  const promo = db().promos.get(promoId);
  if (!promo) throw new AppError('not_found', { messageKey: 'admin.promoNotFound' });

  if (patch.code !== undefined) {
    const code = patch.code.trim().toUpperCase();
    assertDemoPromoCodeFree(code, promoId);
    promo.code = code;
  }
  if (patch.description !== undefined) {
    promo.description_id = patch.description;
    promo.description_en = patch.description;
  }
  if (patch.discountType !== undefined) promo.discount_type = patch.discountType;
  if (patch.discountValue !== undefined) promo.discount_value = patch.discountValue;
  if (patch.minTransaction !== undefined) promo.min_transaction = patch.minTransaction;
  if (patch.maxDiscount !== undefined) promo.max_discount = patch.maxDiscount;
  if (patch.startsAt !== undefined) promo.starts_at = patch.startsAt;
  if (patch.endsAt !== undefined) promo.ends_at = patch.endsAt;
  if (patch.usageLimit !== undefined) promo.usage_limit = patch.usageLimit;
  if (patch.perUserLimit !== undefined) promo.per_user_limit = patch.perUserLimit;
  if (patch.isActive !== undefined) promo.is_active = patch.isActive;

  assertDemoPromoWindow(promo.starts_at, promo.ends_at);

  return { ...promo };
}

export function demoListShippingVehicles(activeOnly = false): ShippingVehicle[] {
  return [...db().shippingVehicles.values()]
    .filter((vehicle) => !activeOnly || vehicle.is_active)
    .sort((a, b) => a.sort_order - b.sort_order || a.name_id.localeCompare(b.name_id))
    .map((vehicle) => ({ ...vehicle }));
}

export interface DemoAdminShippingVehicleInput {
  nameId: string;
  nameEn: string;
  descriptionId: string | null;
  descriptionEn: string | null;
  fee: number;
  sortOrder: number;
  isActive: boolean;
}

export function demoAdminCreateShippingVehicle(
  input: DemoAdminShippingVehicleInput,
): ShippingVehicle {
  const timestamp = nowIso();
  const vehicle: ShippingVehicle = {
    id: nextId('ship'),
    name_id: input.nameId,
    name_en: input.nameEn,
    description_id: input.descriptionId,
    description_en: input.descriptionEn,
    fee: input.fee,
    sort_order: input.sortOrder,
    is_active: input.isActive,
    created_at: timestamp,
    updated_at: timestamp,
  };

  db().shippingVehicles.set(vehicle.id, vehicle);
  return { ...vehicle };
}

export function demoAdminUpdateShippingVehicle(
  vehicleId: string,
  patch: Partial<DemoAdminShippingVehicleInput>,
): ShippingVehicle {
  const vehicle = db().shippingVehicles.get(vehicleId);
  if (!vehicle) throw new AppError('not_found', { messageKey: 'admin.shippingNotFound' });

  if (patch.nameId !== undefined) vehicle.name_id = patch.nameId;
  if (patch.nameEn !== undefined) vehicle.name_en = patch.nameEn;
  if (patch.descriptionId !== undefined) vehicle.description_id = patch.descriptionId;
  if (patch.descriptionEn !== undefined) vehicle.description_en = patch.descriptionEn;
  if (patch.fee !== undefined) vehicle.fee = patch.fee;
  if (patch.sortOrder !== undefined) vehicle.sort_order = patch.sortOrder;
  if (patch.isActive !== undefined) vehicle.is_active = patch.isActive;

  vehicle.updated_at = nowIso();
  return { ...vehicle };
}

export function demoGetDeliverySettings(): DeliverySettings {
  return { ...db().deliverySettings };
}

export function demoAdminSetDeliveryEnabled(isEnabled: boolean): DeliverySettings {
  const settings = db().deliverySettings;
  settings.is_enabled = isEnabled;
  settings.updated_at = nowIso();
  return { ...settings };
}

export function demoListDeliveryTimeSlots(activeOnly = false): DeliveryTimeSlot[] {
  return [...db().deliveryTimeSlots.values()]
    .filter((slot) => !activeOnly || slot.is_active)
    .sort((a, b) => a.sort_order - b.sort_order || a.time_of_day.localeCompare(b.time_of_day))
    .map((slot) => ({ ...slot }));
}

function assertDemoSlotTimeFree(time: string, ignoreId?: string): void {
  const taken = [...db().deliveryTimeSlots.values()].some(
    (slot) => slot.time_of_day === time && slot.id !== ignoreId,
  );
  if (taken) throw new AppError('conflict', { messageKey: 'admin.deliverySlotExists' });
}

export function demoAdminCreateDeliveryTimeSlot(time: string): DeliveryTimeSlot {
  assertDemoSlotTimeFree(time);
  const nextSort =
    [...db().deliveryTimeSlots.values()].reduce((max, slot) => Math.max(max, slot.sort_order), 0) +
    1;
  const timestamp = nowIso();
  const slot: DeliveryTimeSlot = {
    id: nextId('slot'),
    time_of_day: time,
    sort_order: nextSort,
    is_active: true,
    created_at: timestamp,
    updated_at: timestamp,
  };

  db().deliveryTimeSlots.set(slot.id, slot);
  return { ...slot };
}

export function demoAdminUpdateDeliveryTimeSlot(
  slotId: string,
  patch: { timeOfDay?: string; isActive?: boolean },
): DeliveryTimeSlot {
  const slot = db().deliveryTimeSlots.get(slotId);
  if (!slot) throw new AppError('not_found', { messageKey: 'admin.deliverySlotNotFound' });

  if (patch.timeOfDay !== undefined) {
    assertDemoSlotTimeFree(patch.timeOfDay, slotId);
    slot.time_of_day = patch.timeOfDay;
  }
  if (patch.isActive !== undefined) slot.is_active = patch.isActive;

  slot.updated_at = nowIso();
  return { ...slot };
}

export function demoAdminDeleteDeliveryTimeSlot(slotId: string): void {
  const state = db();
  if (!state.deliveryTimeSlots.has(slotId)) {
    throw new AppError('not_found', { messageKey: 'admin.deliverySlotNotFound' });
  }
  state.deliveryTimeSlots.delete(slotId);
}

interface DemoLine {
  product: Product;
  variant: ProductVariant | null;
  quantity: number;
  /** `coalesce(variant.price, product.price)` snapshot. */
  unitPrice: number;
}

/** Finds a variant on a demo product (all variants live on the product row). */
function findVariant(product: Product, variantId: string): ProductVariant | null {
  return product.product_variants?.find((variant) => variant.id === variantId) ?? null;
}

/** A cart line is priced/validated by its colour when one is attached. */
function lineVariant(product: Product, variantId: string | null): ProductVariant | null {
  return variantId ? findVariant(product, variantId) : null;
}

/** Cart lines joined with their product, mirroring `quote_cart()`'s join. */
function purchasableLines(profileId: string): DemoLine[] {
  const state = db();
  const cartId = state.carts.get(profileId);
  if (!cartId) return [];

  const lines: DemoLine[] = [];

  for (const row of state.cartItems) {
    if (row.cartId !== cartId) continue;
    const product = state.products.get(row.productId);
    if (!product || !product.is_active) continue;

    const variant = lineVariant(product, row.variantId);
    if (row.variantId && (!variant || !variant.is_active)) continue;

    lines.push({
      product,
      variant,
      quantity: row.quantity,
      unitPrice: getVariantPrice(product, variant),
    });
  }

  return lines;
}

/** Active vehicle by id, or the first active vehicle when no id is supplied. */
export function resolveDemoShippingVehicle(
  vehicleId?: string | null,
): ShippingVehicle | null {
  const active = demoListShippingVehicles(true);
  if (!vehicleId) return active[0] ?? null;
  return active.find((vehicle) => vehicle.id === vehicleId) ?? null;
}

/**
 * Mirrors `public.quote_cart()`: promo validation order, discount caps,
 * vehicle fee, free-shipping threshold and the empty-cart short circuit.
 */
export function demoQuote(
  profileId: string,
  promoCode?: string | null,
  shippingVehicleId?: string | null,
): QuoteResult {
  const lines = purchasableLines(profileId);
  const subtotal = lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
  const vehicle = resolveDemoShippingVehicle(shippingVehicleId);

  let discount = 0;
  let message = 'none';
  let appliedCode: string | null = null;
  const code = (promoCode ?? '').trim().toUpperCase();

  if (code) {
    const promo = [...db().promos.values()].find((item) => item.code === code) ?? null;
    const now = Date.now();

    if (!promo) {
      message = 'promo_not_found';
    } else if (!promo.is_active) {
      message = 'promo_inactive';
    } else if (now < new Date(promo.starts_at).getTime()) {
      message = 'promo_not_started';
    } else if (now > new Date(promo.ends_at).getTime()) {
      message = 'promo_expired';
    } else if (promo.usage_limit !== null && (promo.used_count ?? 0) >= promo.usage_limit) {
      message = 'promo_exhausted';
    } else {
      const redemptions = db().redemptions.filter(
        (row) => row.promoId === promo.id && row.profileId === profileId,
      ).length;

      if (redemptions >= promo.per_user_limit) {
        message = 'promo_user_limit';
      } else if (subtotal < promo.min_transaction) {
        message = 'promo_min_transaction';
      } else {
        const eligible = lines
          .filter(
            (line) =>
              promo.scope === 'all' ||
              (promo.scope === 'product' && promo.product_ids.includes(line.product.id)) ||
              (promo.scope === 'category' &&
                promo.category_ids.includes(line.product.category_id)),
          )
          .reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);

        if (eligible <= 0) {
          message = 'promo_not_applicable';
        } else {
          const raw =
            promo.discount_type === 'percentage'
              ? Math.round(((eligible * promo.discount_value) / 100) * 100) / 100
              : promo.discount_value;

          let value = Math.min(raw, eligible);
          if (promo.max_discount !== null) value = Math.min(value, promo.max_discount);
          discount = Math.max(value, 0);
          message = 'ok';
          appliedCode = promo.code;
        }
      }
    }
  }

  let shipping = 0;
  if (subtotal <= 0) {
    message = 'none';
    discount = 0;
    appliedCode = null;
    shipping = 0;
  } else if (vehicle) {
    if (
      storeConfig.shipping.freeShippingMin > 0 &&
      subtotal >= storeConfig.shipping.freeShippingMin
    ) {
      shipping = 0;
    } else {
      shipping = vehicle.fee;
    }
  }

  return {
    subtotal,
    discountTotal: discount,
    shippingFee: shipping,
    total: Math.max(subtotal - discount + shipping, 0),
    promoCode: appliedCode,
    promoMessage: message,
    shippingVehicleId: vehicle?.id ?? null,
    shippingVehicleNameId: vehicle?.name_id ?? null,
    shippingVehicleNameEn: vehicle?.name_en ?? null,
  };
}

export function demoEnsureCartId(profileId: string): string {
  const state = db();
  const existing = state.carts.get(profileId);
  if (existing) return existing;

  const cartId = nextId('cart');
  state.carts.set(profileId, cartId);
  return cartId;
}

export function demoGetCartItems(profileId: string): CartItem[] {
  const state = db();
  const cartId = state.carts.get(profileId);
  if (!cartId) return [];

  return state.cartItems
    .filter((row) => row.cartId === cartId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((row) => {
      const product = state.products.get(row.productId);
      if (!product) return null;
      const item: CartItem = {
        id: row.id,
        cart_id: row.cartId,
        product_id: row.productId,
        variant_id: row.variantId ?? null,
        quantity: row.quantity,
        created_at: row.createdAt,
        updated_at: row.updatedAt,
        product: withCategory(product),
        variant: lineVariant(product, row.variantId ?? null),
      };
      return item;
    })
    .filter((item): item is CartItem => item !== null);
}

/** Mirrors `buildCart()` in cart.service.ts. */
function buildDemoCart(profileId: string, items: CartItem[]): Cart {
  const purchasable = items.filter(
    (item) => item.product.is_active && (!item.variant_id || Boolean(item.variant?.is_active)),
  );

  return {
    id: demoEnsureCartId(profileId),
    profile_id: profileId,
    items,
    subtotal: purchasable.reduce(
      (sum, item) => sum + getVariantPrice(item.product, item.variant) * item.quantity,
      0,
    ),
    itemCount: purchasable.reduce((sum, item) => sum + item.quantity, 0),
  };
}

export function demoGetCart(profileId: string): Cart {
  return buildDemoCart(profileId, demoGetCartItems(profileId));
}

export function demoGetCartItemCount(profileId: string): number {
  const state = db();
  const cartId = state.carts.get(profileId);
  if (!cartId) return 0;

  return state.cartItems
    .filter((row) => row.cartId === cartId)
    .reduce((total, row) => total + row.quantity, 0);
}

function demoActiveProduct(productId: string): Product {
  const product = db().products.get(productId);
  if (!product || !product.is_active) throw new AppError('product_not_found');
  return product;
}

/** Mirrors `lineStockCeiling()` in cart.service.ts. */
function demoLineCeiling(product: Product, variant: ProductVariant | null): number {
  if (!variant) return Math.max(0, product.stock);
  return Math.max(0, Math.min(product.stock, variant.stock));
}

export function demoAddCartItem(
  profileId: string,
  productId: string,
  quantity: number,
  variantId: string | null = null,
): Cart {
  const state = db();
  const cartId = demoEnsureCartId(profileId);
  const product = demoActiveProduct(productId);
  const variant = lineVariant(product, variantId);

  if (variantId && (!variant || !variant.is_active)) throw new AppError('product_not_found');

  const minOrder = Math.max(1, variant?.min_order ?? product.min_order);
  const ceiling = demoLineCeiling(product, variant);
  if (ceiling < minOrder) throw new AppError('out_of_stock');

  const existing = state.cartItems.find(
    (row) =>
      row.cartId === cartId &&
      row.productId === productId &&
      (row.variantId ?? null) === (variantId ?? null),
  );
  const requested = (existing?.quantity ?? 0) + Math.max(1, quantity);
  const nextQuantity = clamp(requested, minOrder, ceiling);
  const timestamp = nowIso();

  if (existing) {
    existing.quantity = nextQuantity;
    existing.updatedAt = timestamp;
  } else {
    state.cartItems.push({
      id: nextId('cart-item'),
      cartId,
      productId,
      variantId: variantId ?? null,
      quantity: nextQuantity,
      createdAt: timestamp,
      updatedAt: timestamp,
    });
  }

  return demoGetCart(profileId);
}

export function demoUpdateCartItem(profileId: string, itemId: string, quantity: number): Cart {
  const state = db();
  const cartId = demoEnsureCartId(profileId);

  const row = state.cartItems.find((item) => item.id === itemId && item.cartId === cartId);
  if (!row) throw new AppError('cart_item_not_found');

  const product = demoActiveProduct(row.productId);
  const variantId = row.variantId ?? null;
  const variant = lineVariant(product, variantId);
  const minOrder = Math.max(1, variant?.min_order ?? product.min_order);
  const ceiling =
    variantId && variant && variant.is_active
      ? demoLineCeiling(product, variant)
      : variantId
        ? 0
        : Math.max(0, product.stock);

  if (ceiling < minOrder) throw new AppError('out_of_stock');

  row.quantity = clamp(Math.max(1, quantity), minOrder, ceiling);
  row.updatedAt = nowIso();

  return demoGetCart(profileId);
}

export function demoRemoveCartItem(profileId: string, itemId: string): Cart {
  const state = db();
  const cartId = demoEnsureCartId(profileId);

  state.cartItems = state.cartItems.filter(
    (row) => !(row.id === itemId && row.cartId === cartId),
  );

  return demoGetCart(profileId);
}

export function demoClearCart(profileId: string): Cart {
  const state = db();
  const cartId = demoEnsureCartId(profileId);

  state.cartItems = state.cartItems.filter((row) => row.cartId !== cartId);

  return buildDemoCart(profileId, []);
}

export interface DemoAddressInput {
  label: string;
  recipientName: string;
  phone: string;
  province: string;
  city: string;
  district: string;
  postalCode: string;
  detail: string;
  isDefault?: boolean;
}

function sortAddresses(rows: Address[]): Address[] {
  return [...rows]
    .sort(
      (a, b) =>
        Number(b.is_default) - Number(a.is_default) || b.created_at.localeCompare(a.created_at),
    )
    .map((address) => ({ ...address }));
}

function unsetDefaultAddresses(profileId: string): void {
  for (const address of db().addresses) {
    if (address.profile_id === profileId) address.is_default = false;
  }
}

export function demoListAddresses(profileId: string): Address[] {
  return sortAddresses(db().addresses.filter((address) => address.profile_id === profileId));
}

export function demoGetAddress(profileId: string, addressId: string): Address | null {
  const address = db().addresses.find(
    (item) => item.id === addressId && item.profile_id === profileId,
  );
  return address ? { ...address } : null;
}

export function demoCreateAddress(profileId: string, payload: DemoAddressInput): Address {
  const state = db();
  const existing = state.addresses.filter((address) => address.profile_id === profileId);
  const isFirst = existing.length === 0;
  const shouldBeDefault = isFirst || payload.isDefault === true;

  if (shouldBeDefault && !isFirst) unsetDefaultAddresses(profileId);

  const timestamp = nowIso();
  const address: Address = {
    id: nextId('address'),
    profile_id: profileId,
    label: payload.label,
    recipient_name: payload.recipientName,
    phone: payload.phone,
    province: payload.province,
    city: payload.city,
    district: payload.district,
    postal_code: payload.postalCode,
    detail: payload.detail,
    is_default: shouldBeDefault,
    created_at: timestamp,
    updated_at: timestamp,
  };

  state.addresses.push(address);

  return { ...address };
}

export function demoUpdateAddress(
  profileId: string,
  addressId: string,
  payload: Partial<DemoAddressInput>,
): Address {
  const address = db().addresses.find(
    (item) => item.id === addressId && item.profile_id === profileId,
  );
  if (!address) throw new AppError('address_not_found');

  if (payload.label !== undefined) address.label = payload.label;
  if (payload.recipientName !== undefined) address.recipient_name = payload.recipientName;
  if (payload.phone !== undefined) address.phone = payload.phone;
  if (payload.province !== undefined) address.province = payload.province;
  if (payload.city !== undefined) address.city = payload.city;
  if (payload.district !== undefined) address.district = payload.district;
  if (payload.postalCode !== undefined) address.postal_code = payload.postalCode;
  if (payload.detail !== undefined) address.detail = payload.detail;

  if (payload.isDefault === true) {
    unsetDefaultAddresses(profileId);
    address.is_default = true;
  }

  address.updated_at = nowIso();

  return { ...address };
}

export function demoDeleteAddress(profileId: string, addressId: string): void {
  const state = db();
  const address = state.addresses.find(
    (item) => item.id === addressId && item.profile_id === profileId,
  );
  if (!address) throw new AppError('address_not_found');

  state.addresses = state.addresses.filter((item) => item.id !== addressId);

  if (address.is_default) {
    const remaining = state.addresses.filter((item) => item.profile_id === profileId);
    const next = remaining[0];
    if (next) next.is_default = true;
  }
}

export function demoSetDefaultAddress(profileId: string, addressId: string): void {
  const address = db().addresses.find(
    (item) => item.id === addressId && item.profile_id === profileId,
  );
  if (!address) throw new AppError('address_not_found');

  unsetDefaultAddresses(profileId);
  address.is_default = true;
  address.updated_at = nowIso();
}

const DEMO_PROMO_MESSAGE_KEYS: Record<string, string> = {
  promo_not_found: 'errors.promoNotFound',
  promo_expired: 'errors.promoExpired',
  promo_not_started: 'errors.promoNotStarted',
  promo_exhausted: 'errors.promoExhausted',
  promo_user_limit: 'errors.promoUserLimit',
  promo_min_transaction: 'errors.promoMinTransaction',
  promo_not_applicable: 'errors.promoNotApplicable',
};

/** Mirrors `public.next_order_number()`: BJ-YYYYMMDD-0042. */
function nextOrderNumber(): string {
  const state = db();
  state.orderSequence += 1;

  const now = new Date();
  const stamp = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('');

  return `BJ-${stamp}-${String(state.orderSequence).padStart(4, '0')}`;
}

export interface DemoPlaceOrderInput {
  profileId: string;
  addressId: string;
  promoCode?: string | null;
  notes?: string | null;
  shippingVehicleId?: string | null;
  deliveryDate?: string | null;
  deliveryTime?: string | null;
}

/**
 * Mirrors `public.place_order()`: cart/address/stock validation, price
 * snapshot, promo redemption, stock reservation and cart clearing.
 */
export function demoPlaceOrder(input: DemoPlaceOrderInput): Order {
  const state = db();
  const profileId = input.profileId;

  const cartId = state.carts.get(profileId) ?? null;
  const rows = cartId
    ? state.cartItems.filter((row) => row.cartId === cartId)
    : [];

  const joined = rows.map((row) => ({
    row,
    product: state.products.get(row.productId),
    variant: null as ProductVariant | null,
  }));
  for (const line of joined) {
    line.variant = line.product ? lineVariant(line.product, line.row.variantId ?? null) : null;
  }

  const isLineActive = (line: (typeof joined)[number]): boolean =>
    Boolean(
      line.product?.is_active &&
        (!line.row.variantId || (line.variant && line.variant.is_active)),
    );

  if (!joined.some(isLineActive)) {
    throw new AppError('empty_cart');
  }

  const address = state.addresses.find(
    (item) => item.id === input.addressId && item.profile_id === profileId,
  );
  if (!address) throw new AppError('address_not_found');

  if (joined.some((line) => !isLineActive(line))) {
    throw new AppError('product_not_found');
  }

  const lines = joined.map((line) => ({
    product: line.product as Product,
    variant: line.variant,
    quantity: line.row.quantity,
  }));

  const stockProblem = lines.some(
    ({ product, variant, quantity }) =>
      product.stock < quantity ||
      (variant ? variant.stock < quantity : false) ||
      quantity < Math.max(variant?.min_order ?? product.min_order, 1),
  );
  if (stockProblem) throw new AppError('insufficient_stock');

  const vehicle = resolveDemoShippingVehicle(input.shippingVehicleId);
  if (!vehicle) {
    throw new AppError('invalid_request', { messageKey: 'errors.shippingUnavailable' });
  }

  const quote = demoQuote(profileId, input.promoCode ?? null, vehicle.id);
  if (quote.promoMessage !== 'ok' && quote.promoMessage !== 'none') {
    throw new AppError('promo_invalid', {
      messageKey:
        DEMO_PROMO_MESSAGE_KEYS[quote.promoMessage] ?? 'errors.promoInvalid',
    });
  }

  const timestamp = nowIso();
  const orderId = nextId('order');
  const orderNumber = nextOrderNumber();
  const promo = quote.promoCode
    ? [...state.promos.values()].find((item) => item.code === quote.promoCode) ?? null
    : null;

  const orderItems: OrderItem[] = lines.map(({ product, variant, quantity }) => {
    const unitPrice = getVariantPrice(product, variant);
    return {
      id: nextId('order-item'),
      order_id: orderId,
      product_id: product.id,
      product_name: product.name_id,
      product_slug: product.slug,
      unit: product.unit,
      unit_price: unitPrice,
      quantity,
      subtotal: unitPrice * quantity,
      image_url: getLineImage(product, variant),
      variant_id: variant?.id ?? null,
      variant_name: variant?.name_id ?? null,
      variant_sku: variant?.sku ?? null,
    };
  });

  const order: Order = {
    id: orderId,
    order_number: orderNumber,
    profile_id: profileId,
    status: 'pending_payment',
    payment_status: 'unpaid',
    subtotal: quote.subtotal,
    discount_total: quote.discountTotal,
    shipping_fee: quote.shippingFee,
    total: quote.total,
    promo_code: promo?.code ?? null,
    notes: (input.notes ?? '').trim() || null,
    shipping_address: {
      label: address.label,
      recipient_name: address.recipient_name,
      phone: address.phone,
      province: address.province,
      city: address.city,
      district: address.district,
      postal_code: address.postal_code,
      detail: address.detail,
    },
    shipping_vehicle_id: vehicle.id,
    shipping_vehicle_name_id: vehicle.name_id,
    shipping_vehicle_name_en: vehicle.name_en,
    delivery_date: input.deliveryDate ?? null,
    delivery_time: input.deliveryTime ?? null,
    payment_method: null,
    snap_token: null,
    snap_redirect_url: null,
    paid_at: null,
    expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    created_at: timestamp,
    updated_at: timestamp,
    order_items: orderItems,
  };

  state.orders.push(order);

  // Reserve stock and roll the sold counter forward.
  for (const { product, variant, quantity } of lines) {
    const stored = state.products.get(product.id);
    if (!stored) continue;
    stored.stock -= quantity;
    stored.sold_count += quantity;
    stored.updated_at = timestamp;

    if (variant) {
      const storedVariant = findVariant(stored, variant.id);
      if (storedVariant) {
        storedVariant.stock -= quantity;
        storedVariant.updated_at = timestamp;
      }
    }
  }

  if (promo) {
    state.redemptions.push({ promoId: promo.id, profileId, orderId });
    promo.used_count = (promo.used_count ?? 0) + 1;
  }

  state.cartItems = state.cartItems.filter((row) => row.cartId !== cartId);

  return { ...order, order_items: orderItems.map((item) => ({ ...item })) };
}

function cloneOrder(order: Order): Order {
  return {
    ...order,
    shipping_address: { ...order.shipping_address },
    order_items: (order.order_items ?? []).map((item) => ({ ...item })),
    profile: order.profile ? { ...order.profile } : order.profile,
  };
}

export function demoGetOrderById(orderId: string): Order | null {
  const order = db().orders.find((item) => item.id === orderId);
  return order ? cloneOrder(order) : null;
}

export function demoGetOrderByNumber(profileId: string, orderNumber: string): Order | null {
  const order = db().orders.find(
    (item) => item.order_number === orderNumber && item.profile_id === profileId,
  );
  return order ? cloneOrder(order) : null;
}

export function demoGetOrderByNumberInternal(orderNumber: string): Order | null {
  const order = db().orders.find((item) => item.order_number === orderNumber);
  return order ? cloneOrder(order) : null;
}

export interface DemoOrderListResult {
  orders: Order[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export function demoListOrders(
  profileId: string,
  page = 1,
  pageSize = storeConfig.pagination.ordersPageSize,
): DemoOrderListResult {
  const safePage = Math.max(1, page);
  const rows = db()
    .orders.filter((order) => order.profile_id === profileId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));

  const from = (safePage - 1) * pageSize;
  const total = rows.length;

  return {
    orders: rows.slice(from, from + pageSize).map(cloneOrder),
    total,
    page: safePage,
    pageSize,
    totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
  };
}

/** Mirrors the `orders_restore_stock` trigger when cancelling an order. */
export function demoCancelOrder(profileId: string, orderNumber: string): Order {
  const state = db();
  const order = state.orders.find(
    (item) => item.order_number === orderNumber && item.profile_id === profileId,
  );
  if (!order) throw new AppError('order_not_found');

  if (order.status !== 'pending_payment' || order.payment_status === 'paid') {
    throw new AppError('conflict', { messageKey: 'orders.cancelFailed' });
  }

  // The guard above means the order was still awaiting payment, so the stock
  // has not been returned yet (mirrors the `orders_restore_stock` trigger).
  order.status = 'cancelled';
  if (order.payment_status === 'pending') order.payment_status = 'failed';
  order.updated_at = nowIso();

  for (const item of order.order_items ?? []) {
    if (!item.product_id) continue;
    const product = state.products.get(item.product_id);
    if (!product) continue;
    product.stock += item.quantity;
    product.sold_count = Math.max(product.sold_count - item.quantity, 0);
    product.updated_at = order.updated_at;

    if (item.variant_id) {
      const variant = findVariant(product, item.variant_id);
      if (variant) {
        variant.stock += item.quantity;
        variant.updated_at = order.updated_at;
      }
    }
  }

  return cloneOrder(order);
}

/** Owner panel: every buyer order, newest first, with the buyer attached. */
export function demoListAdminOrders(
  page = 1,
  pageSize = storeConfig.pagination.ordersPageSize,
): DemoOrderListResult {
  const safePage = Math.max(1, page);
  const rows = [...db().orders].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const from = (safePage - 1) * pageSize;
  const total = rows.length;

  return {
    orders: rows.slice(from, from + pageSize).map((order) => {
      const clone = cloneOrder(order);
      const profile = db().profiles.get(order.profile_id);
      if (profile) {
        clone.profile = {
          full_name: profile.full_name,
          phone: profile.phone,
          email: profile.email,
        };
      }
      return clone;
    }),
    total,
    page: safePage,
    pageSize,
    totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
  };
}

export interface DemoPaymentCheckResult {
  order: Order;
  checks: number;
  paid: boolean;
}

/**
 * Demo-only payment simulator. The first status check keeps the order pending;
 * the second marks it paid, matching the manual QA flow in the README.
 */
export function demoSimulatePaymentCheck(
  profileId: string,
  orderNumber: string,
): DemoPaymentCheckResult {
  const state = db();
  const order = state.orders.find(
    (item) => item.order_number === orderNumber && item.profile_id === profileId,
  );
  if (!order) throw new AppError('order_not_found');

  const previousChecks = state.paymentChecks.get(order.id) ?? 0;
  if (order.payment_status === 'paid') {
    return { order: cloneOrder(order), checks: previousChecks, paid: true };
  }

  if (order.status !== 'pending_payment') {
    throw new AppError('conflict', { messageKey: 'payment.statusFailed' });
  }

  const checks = previousChecks + 1;
  state.paymentChecks.set(order.id, checks);

  if (checks >= 2) {
    const timestamp = nowIso();
    order.status = 'paid';
    order.payment_status = 'paid';
    order.payment_method = 'demo';
    order.paid_at = timestamp;
    order.updated_at = timestamp;
  }

  return { order: cloneOrder(order), checks, paid: order.payment_status === 'paid' };
}

export function demoAttachSnapTransaction(): void {
  // Midtrans is not configured in demo mode, so there is nothing to persist.
}

export function demoGetProfile(profileId: string): Profile | null {
  const profile = db().profiles.get(profileId);
  return profile ? { ...profile } : null;
}

export function demoUpdateProfileName(profileId: string, fullName: string): Profile {
  const profile = db().profiles.get(profileId);
  if (!profile) throw new AppError('server_config', { message: 'demo profile missing' });

  profile.full_name = fullName;
  profile.updated_at = nowIso();
  return { ...profile };
}

/** Used at login to grant the owner role to an admin phone number. */
export function demoSetProfileRole(profileId: string, role: UserRole): Profile {
  const profile = db().profiles.get(profileId);
  if (!profile) throw new AppError('server_config', { message: 'demo profile missing' });

  profile.role = role;
  profile.updated_at = nowIso();
  return { ...profile };
}

export interface DemoProfileStats {
  orderCount: number;
  totalSpent: number;
}

export function demoGetProfileStats(profileId: string): DemoProfileStats {
  const rows = db().orders.filter((order) => order.profile_id === profileId);
  return {
    orderCount: rows.length,
    totalSpent: rows
      .filter((order) => order.payment_status === 'paid')
      .reduce((sum, order) => sum + Number(order.total ?? 0), 0),
  };
}

export interface DemoRequestOtpResult {
  devCode: string | null;
  expiresInSeconds: number;
  resendCooldownSeconds: number;
}

/** Issues a demo OTP. The code is always `123456` and is echoed to the UI. */
export function demoRequestOtp(fullName: string, phone: string): DemoRequestOtpResult {
  const state = db();
  const now = Date.now();
  const phoneOtps = [...state.otps.values()].filter((otp) => otp.phone === phone);

  const latest = phoneOtps.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  if (latest) {
    const elapsed = now - new Date(latest.createdAt).getTime();
    const cooldownMs = storeConfig.otp.resendCooldownSeconds * 1000;
    if (elapsed < cooldownMs) {
      throw new AppError('rate_limited', {
        messageKey: 'errors.rateLimited',
        details: { retryAfterSeconds: String(Math.ceil((cooldownMs - elapsed) / 1000)) },
      });
    }
  }

  const hourAgo = now - 60 * 60 * 1000;
  const recentCount = phoneOtps.filter(
    (otp) => new Date(otp.createdAt).getTime() >= hourAgo,
  ).length;
  if (recentCount >= storeConfig.otp.maxRequestsPerHour) {
    throw new AppError('rate_limited', { messageKey: 'errors.rateLimited' });
  }

  // Only the newest OTP stays usable.
  for (const otp of phoneOtps) {
    if (!otp.consumedAt) otp.consumedAt = nowIso();
  }

  const otpId = nextId('otp');
  state.otps.set(otpId, {
    id: otpId,
    phone,
    fullName,
    code: DEMO_OTP_CODE,
    attempts: 0,
    expiresAt: new Date(now + storeConfig.otp.ttlSeconds * 1000).toISOString(),
    consumedAt: null,
    createdAt: new Date(now).toISOString(),
  });

  return {
    devCode: DEMO_OTP_CODE,
    expiresInSeconds: storeConfig.otp.ttlSeconds,
    resendCooldownSeconds: storeConfig.otp.resendCooldownSeconds,
  };
}

/** Validates a demo OTP and returns the matching (or newly created) profile. */
export function demoVerifyOtp(phone: string, code: string): Profile {
  const state = db();
  const otp = [...state.otps.values()]
    .filter((item) => item.phone === phone && !item.consumedAt)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];

  if (!otp) throw new AppError('invalid_otp');

  if (new Date(otp.expiresAt).getTime() <= Date.now()) {
    throw new AppError('otp_expired');
  }

  if (otp.attempts >= storeConfig.otp.maxAttempts) {
    throw new AppError('otp_attempts');
  }

  if (otp.code !== code.trim()) {
    otp.attempts += 1;
    if (otp.attempts >= storeConfig.otp.maxAttempts) throw new AppError('otp_attempts');
    throw new AppError('invalid_otp');
  }

  otp.consumedAt = nowIso();

  const existing = [...state.profiles.values()].find((profile) => profile.phone === phone);
  if (existing) {
    demoEnsureCartId(existing.id);
    return { ...existing };
  }

  const timestamp = nowIso();
  const profile: Profile = {
    id: nextId('profile'),
    full_name: otp.fullName,
    phone,
    email: null,
    role: 'customer',
    created_at: timestamp,
    updated_at: timestamp,
  };

  state.profiles.set(profile.id, profile);
  // Mirrors the `profiles_create_cart` trigger.
  demoEnsureCartId(profile.id);

  return { ...profile };
}

/**
 * Email auto register / auto login in demo mode, mirroring `loginWithEmail`:
 * - New email → registers a customer and requires a name (min 2 chars).
 * - Existing email → reuses the stored profile without overwriting its display
 *   name; in DEMO_MODE `ADMIN_EMAILS` doubles as the owner list, so it promotes
 *   an existing profile to owner when listed there.
 */
export function demoLoginWithEmail(fullName: string, email: string, isOwner = false): Profile {
  const state = db();
  const normalized = email.trim().toLowerCase();
  const typedName = fullName.trim();
  const existing = [...state.profiles.values()].find(
    (profile) => profile.email?.toLowerCase() === normalized,
  );

  if (existing) {
    // Auto login: reuse the stored profile (display name is not overwritten).
    if (isOwner && existing.role !== 'owner') {
      existing.role = 'owner';
      existing.updated_at = nowIso();
    }
    demoEnsureCartId(existing.id);
    return { ...existing };
  }

  // New registration: the name is mandatory and used as the customer's name.
  if (typedName.length < 2) {
    throw new AppError('invalid_request', { messageKey: 'validation.nameMin' });
  }

  const timestamp = nowIso();
  const profile: Profile = {
    id: nextId('profile'),
    full_name: typedName,
    phone: null,
    email: normalized,
    role: isOwner ? 'owner' : 'customer',
    created_at: timestamp,
    updated_at: timestamp,
  };

  state.profiles.set(profile.id, profile);
  // Mirrors the `profiles_create_cart` trigger.
  demoEnsureCartId(profile.id);

  return { ...profile };
}

export function demoCreateSession(
  profileId: string,
  tokenHash: string,
  expiresAt: string,
): void {
  const state = db();
  state.sessions.set(tokenHash, {
    id: nextId('session'),
    profileId,
    tokenHash,
    expiresAt,
    revokedAt: null,
  });
}

export interface DemoSessionContext {
  sessionId: string;
  tokenHash: string;
  expiresAt: string;
  profile: Profile;
}

export function demoGetSession(tokenHash: string): DemoSessionContext | null {
  const session = db().sessions.get(tokenHash);
  if (!session) return null;
  if (session.revokedAt) return null;
  if (new Date(session.expiresAt).getTime() <= Date.now()) return null;

  const profile = db().profiles.get(session.profileId);
  if (!profile) return null;

  return {
    sessionId: session.id,
    tokenHash,
    expiresAt: session.expiresAt,
    profile: { ...profile },
  };
}

export function demoTouchSession(sessionId: string, expiresAt: string): string | null {
  const session = [...db().sessions.values()].find(
    (item) => item.id === sessionId && !item.revokedAt,
  );
  if (!session) return null;

  session.expiresAt = expiresAt;
  return expiresAt;
}

export function demoRevokeSession(tokenHash: string): void {
  const session = db().sessions.get(tokenHash);
  if (session) session.revokedAt = nowIso();
}

export function demoRevokeAllSessions(profileId: string): void {
  const timestamp = nowIso();
  for (const session of db().sessions.values()) {
    if (session.profileId === profileId && !session.revokedAt) {
      session.revokedAt = timestamp;
    }
  }
}
