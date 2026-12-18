import { AppError } from '@/lib/errors';
import { isDemoMode } from '@/lib/demo/mode';
import {
  demoAddCartItem,
  demoClearCart,
  demoEnsureCartId,
  demoGetCart,
  demoGetCartItemCount,
  demoRemoveCartItem,
  demoUpdateCartItem,
} from '@/lib/demo/store';
import { getVariantPrice } from '@/lib/product';
import { asRow, asRows } from '@/lib/rows';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import { clamp } from '@/lib/utils';
import { supportsProductVariants } from '@/lib/variant-schema';
import type { Cart, CartItem, Product, ProductVariant } from '@/types';

interface CartItemRow extends Omit<CartItem, 'product' | 'variant'> {
  product: Product | Product[] | null;
  variant?: ProductVariant | ProductVariant[] | null;
}

const CART_ITEM_SELECT =
  'id, cart_id, product_id, variant_id, quantity, created_at, updated_at, product:products(*, product_images(*)), variant:product_variants(*, variant_images(*))';

/** Same columns without `variant_id` / the variant embed (pre-migration 0008). */
const CART_ITEM_SELECT_LEGACY =
  'id, cart_id, product_id, quantity, created_at, updated_at, product:products(*, product_images(*))';

async function cartItemSelect(): Promise<string> {
  return (await supportsProductVariants()) ? CART_ITEM_SELECT : CART_ITEM_SELECT_LEGACY;
}

function pickVariant(row: CartItemRow): ProductVariant | null {
  const variant = row.variant;
  if (!variant) return null;
  return Array.isArray(variant) ? (variant[0] ?? null) : variant;
}

/** A line is purchasable when its product (and its colour, if any) is active. */
function isLinePurchasable(item: CartItem): boolean {
  if (!item.product.is_active) return false;
  if (!item.variant_id) return true;
  return Boolean(item.variant?.is_active);
}

/** Stock ceiling for a line: place_order() validates both pools. */
function lineStockCeiling(item: Pick<CartItem, 'product' | 'variant'>): number {
  if (!item.variant) return Math.max(0, item.product.stock);
  return Math.max(0, Math.min(item.product.stock, item.variant.stock));
}

export async function ensureCartId(profileId: string): Promise<string> {
  if (isDemoMode()) return demoEnsureCartId(profileId);

  const admin = getSupabaseAdmin();

  const { data: existing } = await admin
    .from('carts')
    .select('id')
    .eq('profile_id', profileId)
    .maybeSingle();

  if (existing?.id) return existing.id as string;

  const { data: created, error } = await admin
    .from('carts')
    .insert({ profile_id: profileId })
    .select('id')
    .single();

  if (created?.id) return created.id as string;

  // Lost a race against the profile trigger (or another tab): re-read.
  const { data: retried } = await admin
    .from('carts')
    .select('id')
    .eq('profile_id', profileId)
    .maybeSingle();

  if (retried?.id) return retried.id as string;

  throw new AppError('server_config', { message: error?.message });
}

function buildCart(cartId: string, profileId: string, items: CartItem[]): Cart {
  const purchasable = items.filter(isLinePurchasable);
  const subtotal = purchasable.reduce(
    (total, item) => total + getVariantPrice(item.product, item.variant) * item.quantity,
    0,
  );

  return {
    id: cartId,
    profile_id: profileId,
    items,
    subtotal,
    itemCount: purchasable.reduce((total, item) => total + item.quantity, 0),
  };
}

export async function getCart(profileId: string): Promise<Cart> {
  if (isDemoMode()) return demoGetCart(profileId);

  const cartId = await ensureCartId(profileId);
  const admin = getSupabaseAdmin();

  const { data, error } = await admin
    .from('cart_items')
    .select(await cartItemSelect())
    .eq('cart_id', cartId)
    .order('created_at', { ascending: true });

  if (error) {
    throw new AppError('server_config', { message: error.message });
  }

  const items = asRows<CartItemRow>(data)
    .filter((row) => Boolean(row.product))
    .map((row) => {
      const product = Array.isArray(row.product) ? row.product[0] : (row.product as Product);
      return {
        id: row.id,
        cart_id: row.cart_id,
        product_id: row.product_id,
        variant_id: row.variant_id ?? null,
        quantity: row.quantity,
        created_at: row.created_at,
        updated_at: row.updated_at,
        product,
        variant: pickVariant(row),
      } satisfies CartItem;
    });

  return buildCart(cartId, profileId, items);
}

export async function getCartItemCount(profileId: string): Promise<number> {
  if (isDemoMode()) return demoGetCartItemCount(profileId);

  const admin = getSupabaseAdmin();

  const { data: cart } = await admin
    .from('carts')
    .select('id')
    .eq('profile_id', profileId)
    .maybeSingle();

  if (!cart?.id) return 0;

  const { data } = await admin
    .from('cart_items')
    .select('quantity')
    .eq('cart_id', cart.id);

  return asRows<{ quantity: number }>(data).reduce((total, row) => total + row.quantity, 0);
}

async function getActiveProduct(productId: string): Promise<Product> {
  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('products')
    .select('*')
    .eq('id', productId)
    .eq('is_active', true)
    .maybeSingle();

  if (error) throw new AppError('server_config', { message: error.message });

  const product = asRow<Product>(data);
  if (!product) throw new AppError('product_not_found');
  return product;
}

/** Reads a variant scoped to its product (active or not; callers decide). */
async function getVariant(productId: string, variantId: string): Promise<ProductVariant | null> {
  // Pre-migration 0008 there is no variant table: callers treat null as "no such variant".
  if (!(await supportsProductVariants())) return null;

  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('product_variants')
    .select('*')
    .eq('id', variantId)
    .eq('product_id', productId)
    .maybeSingle();

  if (error) throw new AppError('server_config', { message: error.message });
  return asRow<ProductVariant>(data);
}

async function findCartLine(
  cartId: string,
  productId: string,
  variantId: string | null,
): Promise<{ id: string; quantity: number } | null> {
  const admin = getSupabaseAdmin();
  const base = admin
    .from('cart_items')
    .select('id, quantity')
    .eq('cart_id', cartId)
    .eq('product_id', productId);

  const supportsVariants = await supportsProductVariants();
  const scoped = supportsVariants
    ? variantId
      ? base.eq('variant_id', variantId)
      : base.is('variant_id', null)
    : base;

  const { data } = await scoped.maybeSingle();

  return (data as { id: string; quantity: number } | null) ?? null;
}

export async function addCartItem(
  profileId: string,
  productId: string,
  quantity: number,
  variantId: string | null = null,
): Promise<Cart> {
  if (isDemoMode()) return demoAddCartItem(profileId, productId, quantity, variantId);

  const cartId = await ensureCartId(profileId);
  const product = await getActiveProduct(productId);
  const variant = variantId ? await getVariant(productId, variantId) : null;

  if (variantId && (!variant || !variant.is_active)) throw new AppError('product_not_found');

  const minOrder = Math.max(1, variant ? (variant.min_order ?? product.min_order) : product.min_order);
  const ceiling = lineStockCeiling({ product, variant });
  if (ceiling < minOrder) throw new AppError('out_of_stock');

  const admin = getSupabaseAdmin();
  const existing = await findCartLine(cartId, productId, variantId);
  const requested = (existing?.quantity ?? 0) + Math.max(1, quantity);
  const nextQuantity = clamp(requested, minOrder, ceiling);

  if (existing?.id) {
    const { error } = await admin
      .from('cart_items')
      .update({ quantity: nextQuantity })
      .eq('id', existing.id);

    if (error) throw new AppError('server_config', { message: error.message });
    return getCart(profileId);
  }

  const supportsVariants = await supportsProductVariants();
  const { error } = await admin.from('cart_items').insert({
    cart_id: cartId,
    product_id: productId,
    ...(supportsVariants && variantId ? { variant_id: variantId } : {}),
    quantity: nextQuantity,
  });

  if (error) {
    // Lost a race against another tab adding the same line: bump it instead.
    if (error.code === '23505') {
      const raced = await findCartLine(cartId, productId, variantId);
      if (raced?.id) {
        const merged = clamp(raced.quantity + Math.max(1, quantity), minOrder, ceiling);
        await admin.from('cart_items').update({ quantity: merged }).eq('id', raced.id);
        return getCart(profileId);
      }
    }
    throw new AppError('server_config', { message: error.message });
  }

  return getCart(profileId);
}

export async function updateCartItem(
  profileId: string,
  itemId: string,
  quantity: number,
): Promise<Cart> {
  if (isDemoMode()) return demoUpdateCartItem(profileId, itemId, quantity);

  const cartId = await ensureCartId(profileId);
  const admin = getSupabaseAdmin();

  const supportsVariants = await supportsProductVariants();
  const itemSelect: string = supportsVariants ? 'id, product_id, variant_id' : 'id, product_id';
  const { data: item } = await admin
    .from('cart_items')
    .select(itemSelect)
    .eq('id', itemId)
    .eq('cart_id', cartId)
    .maybeSingle();

  const line = asRow<{ product_id: string; variant_id?: string | null }>(item);
  if (!line?.product_id) throw new AppError('cart_item_not_found');

  const productId = line.product_id;
  const variantId = supportsVariants ? (line.variant_id ?? null) : null;
  const product = await getActiveProduct(productId);
  const variant = variantId ? await getVariant(productId, variantId) : null;

  const minOrder = Math.max(1, variant ? (variant.min_order ?? product.min_order) : product.min_order);
  const ceiling =
    variantId && variant && variant.is_active
      ? Math.min(product.stock, variant.stock)
      : variantId
        ? 0
        : product.stock;

  if (ceiling < minOrder) throw new AppError('out_of_stock');

  const nextQuantity = clamp(Math.max(1, quantity), minOrder, ceiling);

  const { error } = await admin
    .from('cart_items')
    .update({ quantity: nextQuantity })
    .eq('id', itemId)
    .eq('cart_id', cartId);

  if (error) throw new AppError('server_config', { message: error.message });
  return getCart(profileId);
}

export async function removeCartItem(profileId: string, itemId: string): Promise<Cart> {
  if (isDemoMode()) return demoRemoveCartItem(profileId, itemId);

  const cartId = await ensureCartId(profileId);
  const admin = getSupabaseAdmin();

  const { error } = await admin
    .from('cart_items')
    .delete()
    .eq('id', itemId)
    .eq('cart_id', cartId);

  if (error) throw new AppError('server_config', { message: error.message });
  return getCart(profileId);
}

export async function clearCart(profileId: string): Promise<Cart> {
  if (isDemoMode()) return demoClearCart(profileId);

  const cartId = await ensureCartId(profileId);
  const admin = getSupabaseAdmin();

  const { error } = await admin.from('cart_items').delete().eq('cart_id', cartId);
  if (error) throw new AppError('server_config', { message: error.message });

  return buildCart(cartId, profileId, []);
}
