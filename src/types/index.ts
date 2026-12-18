export type UserRole = 'customer' | 'owner';

export type ProductUnit =
  | 'sak'
  | 'kg'
  | 'batang'
  | 'meter'
  | 'm2'
  | 'm3'
  | 'buah'
  | 'lembar'
  | 'dus'
  | 'unit';

export type DiscountType = 'percentage' | 'fixed';

export type PromoScope = 'all' | 'product' | 'category';

export type OrderStatus =
  | 'pending_payment'
  | 'paid'
  | 'processing'
  | 'shipped'
  | 'completed'
  | 'cancelled'
  | 'expired';

export type PaymentStatus = 'unpaid' | 'pending' | 'paid' | 'failed' | 'expired' | 'refunded';

export interface Profile {
  id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  auth_user_id?: string | null;
  role: UserRole;
  created_at: string;
  updated_at: string;
}

export interface Category {
  id: string;
  slug: string;
  name_id: string;
  name_en: string;
  description_id: string | null;
  description_en: string | null;
  icon: string | null;
  sort_order: number;
  is_active: boolean;
}

export interface ProductImage {
  id: string;
  product_id: string;
  url: string;
  alt: string | null;
  sort_order: number;
  is_primary: boolean;
}

/** Photo belonging to a single colour variant (0008). */
export interface VariantImage {
  id: string;
  variant_id: string;
  url: string;
  alt: string | null;
  sort_order: number;
  is_primary: boolean;
}

/**
 * Owner-managed colour option. `price` null inherits `products.price`;
 * `stock` is the variant's own pool.
 */
export interface ProductVariant {
  id: string;
  product_id: string;
  name_id: string;
  name_en: string;
  color_hex: string | null;
  sku: string;
  price: number | null;
  stock: number;
  is_active: boolean;
  sort_order: number;
  /** Optional — added by migration 0010, so rows may lack them before it runs. */
  description?: string | null;
  compare_price?: number | null;
  min_order?: number;
  created_at: string;
  updated_at: string;
  variant_images?: VariantImage[];
}

export interface Product {
  id: string;
  category_id: string;
  sku: string;
  slug: string;
  name_id: string;
  name_en: string;
  description_id: string | null;
  description_en: string | null;
  price: number;
  compare_at_price: number | null;
  unit: ProductUnit;
  stock: number;
  min_order: number;
  brand: string | null;
  is_active: boolean;
  is_featured: boolean;
  /** Optional — added by migration 0009, so rows may lack them before it runs. */
  cost_price?: number | null;
  price_unit?: ProductUnit | null;
  stock_unit?: ProductUnit | null;
  low_stock_threshold?: number;
  material_type?: string | null;
  is_visible?: boolean;
  sold_count: number;
  created_at: string;
  updated_at: string;
  category?: Category | null;
  product_images?: ProductImage[];
  product_variants?: ProductVariant[];
}

export interface CartItem {
  id: string;
  cart_id: string;
  product_id: string;
  /** Null for products without colour options (and for legacy lines). */
  variant_id: string | null;
  quantity: number;
  product: Product;
  /** Embed of product_variants with its images; null for variant-less lines. */
  variant?: ProductVariant | null;
  created_at: string;
  updated_at: string;
}

export interface Cart {
  id: string;
  profile_id: string;
  items: CartItem[];
  subtotal: number;
  itemCount: number;
}

export interface Address {
  id: string;
  profile_id: string;
  label: string;
  recipient_name: string;
  phone: string;
  province: string;
  city: string;
  district: string;
  postal_code: string;
  detail: string;
  is_default: boolean;
  created_at: string;
  updated_at: string;
}

/** Delivery vehicle managed by the store owner (e.g. small or large truck). */
export interface ShippingVehicle {
  id: string;
  name_id: string;
  name_en: string;
  description_id: string | null;
  description_en: string | null;
  fee: number;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

/** Global delivery switch managed from the owner panel. */
export interface DeliverySettings {
  is_enabled: boolean;
  updated_at: string;
}

/** Daily delivery hour option managed by the store owner (HH:MM, store timezone). */
export interface DeliveryTimeSlot {
  id: string;
  time_of_day: string;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

/** Minimal buyer information embedded in owner order queries. */
export interface OrderCustomer {
  full_name: string;
  phone: string | null;
  email?: string | null;
}

export interface PromoCode {
  id: string;
  code: string;
  description_id: string | null;
  description_en: string | null;
  discount_type: DiscountType;
  discount_value: number;
  min_transaction: number;
  max_discount: number | null;
  starts_at: string;
  ends_at: string;
  usage_limit: number | null;
  per_user_limit: number;
  scope: PromoScope;
  product_ids: string[];
  category_ids: string[];
  is_active: boolean;
  used_count?: number;
}

export interface OrderItem {
  id: string;
  order_id: string;
  product_id: string | null;
  product_name: string;
  product_slug: string | null;
  unit: ProductUnit;
  unit_price: number;
  quantity: number;
  subtotal: number;
  image_url: string | null;
  /** Variant snapshot written by place_order(); null for variant-less lines. */
  variant_id?: string | null;
  variant_name?: string | null;
  variant_sku?: string | null;
}

export interface Order {
  id: string;
  order_number: string;
  profile_id: string;
  status: OrderStatus;
  payment_status: PaymentStatus;
  subtotal: number;
  discount_total: number;
  shipping_fee: number;
  total: number;
  promo_code: string | null;
  notes: string | null;
  shipping_address: OrderAddressSnapshot;
  /** Vehicle snapshot taken at checkout so later admin edits do not rewrite history. */
  shipping_vehicle_id: string | null;
  shipping_vehicle_name_id: string | null;
  shipping_vehicle_name_en: string | null;
  /** Delivery schedule snapshot (store-local date + HH:MM) chosen at checkout. */
  delivery_date: string | null;
  delivery_time: string | null;
  payment_method: string | null;
  snap_token: string | null;
  snap_redirect_url: string | null;
  paid_at: string | null;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
  order_items?: OrderItem[];
  /** Present on owner order queries only. */
  profile?: OrderCustomer | null;
}

export interface OrderAddressSnapshot {
  label: string;
  recipient_name: string;
  phone: string;
  province: string;
  city: string;
  district: string;
  postal_code: string;
  detail: string;
}

export interface QuoteResult {
  subtotal: number;
  discountTotal: number;
  shippingFee: number;
  total: number;
  promoCode: string | null;
  promoMessage: string;
  shippingVehicleId: string | null;
  shippingVehicleNameId: string | null;
  shippingVehicleNameEn: string | null;
}

export interface SessionUser {
  id: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  role: UserRole;
}
