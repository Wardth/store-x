import { isDemoMode } from '@/lib/demo/mode';
import {
  demoGetBestSellers,
  demoGetCategories,
  demoGetCategoryBySlug,
  demoGetNewestProducts,
  demoGetProductBySlug,
  demoGetProducts,
  demoGetRelatedProducts,
} from '@/lib/demo/store';
import { tryGetCatalogClient } from '@/lib/supabase/server';
import { asCount, asRow, asRows } from '@/lib/rows';
import { supportsProductMerchandising } from '@/lib/schema-support';
import { parsePositiveInt, safeNumber, sanitizeText } from '@/lib/utils';
import { supportsProductVariants } from '@/lib/variant-schema';
import type { Category, Product } from '@/types';

export type ProductSort = 'newest' | 'price_asc' | 'price_desc' | 'popular' | 'name_asc';

export interface ProductQuery {
  search?: string;
  categorySlug?: string;
  minPrice?: number | null;
  maxPrice?: number | null;
  sort?: ProductSort;
  page?: number;
  pageSize?: number;
  featuredOnly?: boolean;
}

export interface ProductListResult {
  products: Product[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  available: boolean;
}

export const PRODUCT_SELECT =
  '*, category:categories(*), product_images(*), product_variants(*, variant_images(*))';

/** Same columns minus the variant embed, used before migration 0008 is applied. */
export const PRODUCT_SELECT_LEGACY = '*, category:categories(*), product_images(*)';

/** Picks the product select that matches the schema currently deployed. */
export async function productSelect(): Promise<string> {
  return (await supportsProductVariants()) ? PRODUCT_SELECT : PRODUCT_SELECT_LEGACY;
}

/** Keeps PostgREST filter syntax safe by allowing only readable search characters. */
function sanitizeSearchTerm(value: string): string {
  return sanitizeText(value).replace(/[%_,()*\\]/g, '').slice(0, 80);
}

function sortToOrder(sort: ProductSort): { column: string; ascending: boolean } {
  switch (sort) {
    case 'price_asc':
      return { column: 'price', ascending: true };
    case 'price_desc':
      return { column: 'price', ascending: false };
    case 'popular':
      return { column: 'sold_count', ascending: false };
    case 'name_asc':
      return { column: 'name_id', ascending: true };
    case 'newest':
    default:
      return { column: 'created_at', ascending: false };
  }
}

export async function getCategories(): Promise<Category[]> {
  if (isDemoMode()) return demoGetCategories();

  const client = tryGetCatalogClient();
  if (!client) return [];

  const { data, error } = await client
    .from('categories')
    .select('*')
    .eq('is_active', true)
    .order('sort_order', { ascending: true });

  if (error) {
    console.error('[catalog] getCategories failed:', error.message);
    return [];
  }
  return asRows<Category>(data);
}

export async function getCategoryBySlug(slug: string): Promise<Category | null> {
  if (isDemoMode()) return demoGetCategoryBySlug(slug);

  const client = tryGetCatalogClient();
  if (!client) return null;

  const { data, error } = await client
    .from('categories')
    .select('*')
    .eq('slug', slug)
    .eq('is_active', true)
    .maybeSingle();

  if (error) return null;
  return asRow<Category>(data);
}

export async function getProducts(query: ProductQuery = {}): Promise<ProductListResult> {
  if (isDemoMode()) return demoGetProducts(query);

  const client = tryGetCatalogClient();
  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(48, Math.max(1, query.pageSize ?? 12));
  const empty: ProductListResult = {
    products: [],
    total: 0,
    page,
    pageSize,
    totalPages: 0,
    available: Boolean(client),
  };
  if (!client) return empty;

  let categoryId: string | null = null;
  if (query.categorySlug) {
    const category = await getCategoryBySlug(query.categorySlug);
    if (!category) return empty;
    categoryId = category.id;
  }

  let request = client
    .from('products')
    .select(await productSelect(), { count: 'exact' })
    .eq('is_active', true);

  // 0009: "tampil di website" — keep hidden products out of the storefront.
  if (await supportsProductMerchandising()) request = request.eq('is_visible', true);

  if (categoryId) request = request.eq('category_id', categoryId);
  if (query.featuredOnly) request = request.eq('is_featured', true);

  const search = query.search ? sanitizeSearchTerm(query.search) : '';
  if (search) {
    request = request.or(
      `name_id.ilike.%${search}%,name_en.ilike.%${search}%,sku.ilike.%${search}%,brand.ilike.%${search}%`,
    );
  }

  if (typeof query.minPrice === 'number') request = request.gte('price', query.minPrice);
  if (typeof query.maxPrice === 'number') request = request.lte('price', query.maxPrice);

  const { column, ascending } = sortToOrder(query.sort ?? 'newest');
  const from = (page - 1) * pageSize;

  const { data, error, count } = await request
    .order(column, { ascending })
    .range(from, from + pageSize - 1);

  if (error) {
    console.error('[catalog] getProducts failed:', error.message);
    return { ...empty, available: false };
  }

  const total = asCount(count);
  return {
    products: asRows<Product>(data),
    total,
    page,
    pageSize,
    totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
    available: true,
  };
}

export async function getProductBySlug(slug: string): Promise<Product | null> {
  if (isDemoMode()) return demoGetProductBySlug(slug);

  const client = tryGetCatalogClient();
  if (!client) return null;

  let request = client
    .from('products')
    .select(await productSelect())
    .eq('slug', slug)
    .eq('is_active', true);

  if (await supportsProductMerchandising()) request = request.eq('is_visible', true);

  const { data, error } = await request.maybeSingle();

  if (error) {
    console.error('[catalog] getProductBySlug failed:', error.message);
    return null;
  }
  return asRow<Product>(data);
}

export async function getBestSellers(limit = 8): Promise<Product[]> {
  if (isDemoMode()) return demoGetBestSellers(limit);

  const client = tryGetCatalogClient();
  if (!client) return [];

  let request = client
    .from('products')
    .select(await productSelect())
    .eq('is_active', true)
    .gt('stock', 0);

  if (await supportsProductMerchandising()) request = request.eq('is_visible', true);

  const { data, error } = await request
    .order('sold_count', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) return [];
  return asRows<Product>(data);
}

export async function getNewestProducts(limit = 8): Promise<Product[]> {
  if (isDemoMode()) return demoGetNewestProducts(limit);

  const client = tryGetCatalogClient();
  if (!client) return [];

  let request = client
    .from('products')
    .select(await productSelect())
    .eq('is_active', true);

  if (await supportsProductMerchandising()) request = request.eq('is_visible', true);

  const { data, error } = await request
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) return [];
  return asRows<Product>(data);
}

export async function getFeaturedProducts(limit = 8): Promise<Product[]> {
  if (isDemoMode()) {
    return demoGetProducts({ featuredOnly: true, sort: 'popular', pageSize: limit }).products;
  }

  const client = tryGetCatalogClient();
  if (!client) return [];

  let request = client
    .from('products')
    .select(await productSelect())
    .eq('is_active', true)
    .eq('is_featured', true);

  if (await supportsProductMerchandising()) request = request.eq('is_visible', true);

  const { data, error } = await request
    .order('sold_count', { ascending: false })
    .limit(limit);

  if (error) return [];
  return asRows<Product>(data);
}

export async function getRelatedProducts(
  categoryId: string,
  excludeProductId: string,
  limit = 4,
): Promise<Product[]> {
  if (isDemoMode()) return demoGetRelatedProducts(categoryId, excludeProductId, limit);

  const client = tryGetCatalogClient();
  if (!client) return [];

  let request = client
    .from('products')
    .select(await productSelect())
    .eq('is_active', true)
    .eq('category_id', categoryId);

  if (await supportsProductMerchandising()) request = request.eq('is_visible', true);

  const { data, error } = await request
    .neq('id', excludeProductId)
    .order('sold_count', { ascending: false })
    .limit(limit);

  if (error) return [];
  return asRows<Product>(data);
}

export function parseProductQuery(
  params: Record<string, string | string[] | undefined>,
  defaultPageSize: number,
): ProductQuery {
  const first = (value: string | string[] | undefined): string | undefined =>
    Array.isArray(value) ? value[0] : value;

  const sortValue = first(params.sort);
  const allowedSorts: ProductSort[] = ['newest', 'price_asc', 'price_desc', 'popular', 'name_asc'];

  return {
    search: first(params.q)?.slice(0, 80),
    categorySlug: first(params.category),
    minPrice: safeNumber(first(params.min)),
    maxPrice: safeNumber(first(params.max)),
    sort: allowedSorts.includes(sortValue as ProductSort) ? (sortValue as ProductSort) : 'newest',
    page: parsePositiveInt(first(params.page), 1),
    pageSize: defaultPageSize,
  };
}
