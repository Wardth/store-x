-- =============================================================================
-- Bangun Jaya — 0001 initial schema
-- -----------------------------------------------------------------------------
-- Tables, enums and constraints for the storefront.
-- Apply with:  supabase db push   (or paste into the SQL editor in order)
-- =============================================================================

create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- Enums (mirrors src/types/index.ts)
-- -----------------------------------------------------------------------------
create type public.user_role as enum ('customer', 'owner');

create type public.product_unit as enum (
  'sak', 'kg', 'batang', 'meter', 'm2', 'm3', 'buah', 'lembar', 'dus', 'unit'
);

create type public.discount_type as enum ('percentage', 'fixed');

create type public.promo_scope as enum ('all', 'product', 'category');

create type public.order_status as enum (
  'pending_payment', 'paid', 'processing', 'shipped', 'completed', 'cancelled', 'expired'
);

create type public.payment_status as enum (
  'unpaid', 'pending', 'paid', 'failed', 'expired', 'refunded'
);

-- -----------------------------------------------------------------------------
-- Buyer identity
-- Phone numbers are always stored normalised as 628xxxxxxxxx (src/lib/phone.ts).
-- -----------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (char_length(btrim(full_name)) between 2 and 80),
  phone text not null check (phone ~ '^628[0-9]{7,12}$'),
  role public.user_role not null default 'customer',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_phone_key unique (phone)
);

comment on table public.profiles is 'Buyers and store owners. Created on the first successful OTP verification.';

-- -----------------------------------------------------------------------------
-- Catalog
-- -----------------------------------------------------------------------------
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name_id text not null,
  name_en text not null,
  description_id text,
  description_en text,
  icon text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint categories_slug_key unique (slug)
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.categories (id) on delete restrict,
  sku text not null,
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name_id text not null,
  name_en text not null,
  description_id text,
  description_en text,
  price numeric(14, 2) not null check (price >= 0),
  compare_at_price numeric(14, 2) check (compare_at_price is null or compare_at_price >= price),
  unit public.product_unit not null default 'unit',
  stock integer not null default 0 check (stock >= 0),
  min_order integer not null default 1 check (min_order >= 1),
  brand text,
  is_active boolean not null default true,
  is_featured boolean not null default false,
  sold_count integer not null default 0 check (sold_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint products_sku_key unique (sku),
  constraint products_slug_key unique (slug)
);

comment on column public.products.sold_count is
  'Incremented by place_order(), decremented by the cancel trigger. Drives the "popular" sort.';

create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  url text not null,
  alt text,
  sort_order integer not null default 0,
  is_primary boolean not null default false,
  created_at timestamptz not null default now()
);

create unique index product_images_one_primary_idx
  on public.product_images (product_id)
  where is_primary;

-- -----------------------------------------------------------------------------
-- Cart (one per profile, created by the profiles insert trigger)
-- -----------------------------------------------------------------------------
create table public.carts (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint carts_profile_id_key unique (profile_id)
);

create table public.cart_items (
  id uuid primary key default gen_random_uuid(),
  cart_id uuid not null references public.carts (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  quantity integer not null check (quantity > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Upsert target used by cart.service.ts (`onConflict: 'cart_id,product_id'`).
  constraint cart_items_cart_product_key unique (cart_id, product_id)
);

-- -----------------------------------------------------------------------------
-- Delivery addresses
-- -----------------------------------------------------------------------------
create table public.addresses (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  label text not null check (char_length(btrim(label)) between 1 and 40),
  recipient_name text not null check (char_length(btrim(recipient_name)) between 2 and 80),
  phone text not null check (phone ~ '^628[0-9]{7,12}$'),
  province text not null,
  city text not null,
  district text not null,
  postal_code text not null check (postal_code ~ '^[0-9]{5}$'),
  detail text not null check (char_length(btrim(detail)) between 10 and 300),
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- Promotions
-- -----------------------------------------------------------------------------
create table public.promo_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null check (code = upper(btrim(code))),
  description_id text,
  description_en text,
  discount_type public.discount_type not null,
  discount_value numeric(14, 2) not null check (discount_value > 0),
  min_transaction numeric(14, 2) not null default 0 check (min_transaction >= 0),
  max_discount numeric(14, 2) check (max_discount is null or max_discount > 0),
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  usage_limit integer check (usage_limit is null or usage_limit > 0),
  per_user_limit integer not null default 1 check (per_user_limit > 0),
  scope public.promo_scope not null default 'all',
  product_ids uuid[] not null default '{}',
  category_ids uuid[] not null default '{}',
  is_active boolean not null default true,
  used_count integer not null default 0 check (used_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint promo_codes_code_key unique (code),
  constraint promo_codes_window_check check (ends_at > starts_at),
  constraint promo_codes_percentage_check check (
    discount_type <> 'percentage' or (discount_value > 0 and discount_value <= 100)
  )
);

create table public.promo_redemptions (
  id uuid primary key default gen_random_uuid(),
  promo_id uuid not null references public.promo_codes (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  order_id uuid not null,
  created_at timestamptz not null default now(),
  -- One redemption per order; the unique pair also enforces per_user_limit lookups.
  constraint promo_redemptions_order_key unique (order_id)
);

-- -----------------------------------------------------------------------------
-- Orders
-- -----------------------------------------------------------------------------
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null,
  profile_id uuid not null references public.profiles (id) on delete restrict,
  status public.order_status not null default 'pending_payment',
  payment_status public.payment_status not null default 'unpaid',
  subtotal numeric(14, 2) not null check (subtotal >= 0),
  discount_total numeric(14, 2) not null default 0 check (discount_total >= 0),
  shipping_fee numeric(14, 2) not null default 0 check (shipping_fee >= 0),
  total numeric(14, 2) not null check (total >= 0),
  promo_id uuid references public.promo_codes (id) on delete set null,
  promo_code text,
  notes text check (notes is null or char_length(notes) <= 500),
  -- Immutable copy of the address at checkout time (OrderAddressSnapshot).
  shipping_address jsonb not null,
  payment_method text,
  snap_token text,
  snap_redirect_url text,
  paid_at timestamptz,
  expires_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint orders_order_number_key unique (order_number),
  constraint orders_totals_match_check check (total = subtotal - discount_total + shipping_fee)
);

comment on column public.orders.shipping_address is
  'Snapshot of the delivery address: label, recipient_name, phone, province, city, district, postal_code, detail.';

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  product_name text not null,
  product_slug text,
  unit public.product_unit not null,
  unit_price numeric(14, 2) not null check (unit_price >= 0),
  quantity integer not null check (quantity > 0),
  subtotal numeric(14, 2) not null check (subtotal >= 0),
  image_url text,
  created_at timestamptz not null default now(),
  constraint order_items_line_total_check check (subtotal = unit_price * quantity)
);

alter table public.promo_redemptions
  add constraint promo_redemptions_order_id_fkey
  foreign key (order_id) references public.orders (id) on delete cascade;

-- -----------------------------------------------------------------------------
-- Phone OTP + opaque session tokens (custom auth, no Supabase auth users)
-- -----------------------------------------------------------------------------
create table public.auth_otps (
  id uuid primary key default gen_random_uuid(),
  phone text not null check (phone ~ '^628[0-9]{7,12}$'),
  full_name text not null,
  code_hash text not null,
  attempts integer not null default 0 check (attempts >= 0),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.auth_sessions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  token_hash text not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  ip text,
  user_agent text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  constraint auth_sessions_token_hash_key unique (token_hash)
);

-- -----------------------------------------------------------------------------
-- Indexes
-- -----------------------------------------------------------------------------
create index products_category_idx on public.products (category_id);
create index products_active_created_idx on public.products (is_active, created_at desc);
create index products_active_price_idx on public.products (is_active, price);
create index products_sold_count_idx on public.products (sold_count desc);
create index products_featured_idx on public.products (is_featured) where is_featured;
create index categories_sort_idx on public.categories (is_active, sort_order);

create index cart_items_cart_idx on public.cart_items (cart_id);
create index addresses_profile_idx on public.addresses (profile_id, is_default desc, created_at desc);

create index promo_codes_window_idx on public.promo_codes (is_active, starts_at, ends_at);
create index promo_redemptions_profile_idx on public.promo_redemptions (promo_id, profile_id);

create index orders_profile_created_idx on public.orders (profile_id, created_at desc);
create index orders_status_idx on public.orders (status);
create index orders_pending_expiry_idx on public.orders (expires_at) where status = 'pending_payment';
create index order_items_order_idx on public.order_items (order_id);

create index auth_otps_phone_created_idx on public.auth_otps (phone, created_at desc);
create index auth_sessions_profile_idx on public.auth_sessions (profile_id);
create index auth_sessions_expires_idx on public.auth_sessions (expires_at);
