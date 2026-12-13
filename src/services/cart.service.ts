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
import { asRow, asRows } from '@/lib/rows';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import { clamp } from '@/lib/utils';
import type { Cart, CartItem, Product } from '@/types';

interface CartItemRow extends Omit<CartItem, 'product'> {
  product: Product | Product[] | null;
}

const CART_ITEM_SELECT =
  'id, cart_id, product_id, quantity, created_at, updated_at, product:products(*, product_images(*))';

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
  const purchasable = items.filter((item) => item.product.is_active);
  const subtotal = purchasable.reduce(
    (total, item) => total + item.product.price * item.quantity,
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
    .select(CART_ITEM_SELECT)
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
        quantity: row.quantity,
        created_at: row.created_at,
        updated_at: row.updated_at,
        product,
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

export async function addCartItem(
  profileId: string,
  productId: string,
  quantity: number,
): Promise<Cart> {
  if (isDemoMode()) return demoAddCartItem(profileId, productId, quantity);

  const cartId = await ensureCartId(profileId);
  const product = await getActiveProduct(productId);

  const minOrder = Math.max(1, product.min_order);
  if (product.stock < minOrder) throw new AppError('out_of_stock');

  const admin = getSupabaseAdmin();
  const { data: existing } = await admin
    .from('cart_items')
    .select('id, quantity')
    .eq('cart_id', cartId)
    .eq('product_id', productId)
    .maybeSingle();

  const requested = (existing?.quantity ?? 0) + Math.max(1, quantity);
  const nextQuantity = clamp(requested, minOrder, product.stock);

  const { error } = await admin.from('cart_items').upsert(
    { cart_id: cartId, product_id: productId, quantity: nextQuantity },
    { onConflict: 'cart_id,product_id' },
  );

  if (error) throw new AppError('server_config', { message: error.message });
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

  const { data: item } = await admin
    .from('cart_items')
    .select('id, product_id')
    .eq('id', itemId)
    .eq('cart_id', cartId)
    .maybeSingle();

  if (!item?.product_id) throw new AppError('cart_item_not_found');

  const product = await getActiveProduct(item.product_id as string);
  const minOrder = Math.max(1, product.min_order);
  if (product.stock < minOrder) throw new AppError('out_of_stock');

  const nextQuantity = clamp(Math.max(1, quantity), minOrder, product.stock);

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
