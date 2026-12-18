-- =============================================================================
-- UD. SINAR DEBORA — ONE-SHOT APPLY: migrations 0008 -> 0011 (variants, etc.)
-- -----------------------------------------------------------------------------
-- Paste the WHOLE file into Supabase Dashboard -> SQL Editor -> Run, ONCE.
-- It is a verbatim concatenation of:
--   * supabase/migrations/0008_product_variants.sql
--   * supabase/migrations/0009_product_merchandising.sql
--   * supabase/migrations/0010_product_variant_details.sql
--   * supabase/migrations/0011_dynamic_categories.sql
-- 0008 and 0009 are NOT idempotent: run each exactly once.
-- After running it, `npm run test:db` must print DB_SMOKE_OK.
-- =============================================================================

-- >>> BEGIN supabase/migrations/0008_product_variants.sql
-- =============================================================================
-- UD. SINAR DEBORA — 0008 product variants (colour options)
-- -----------------------------------------------------------------------------
-- The owner can sell a product in several colours. A variant carries its own
-- SKU, optional price override (null = inherit products.price), its own stock
-- pool and its own photo gallery (`variant_images`).
--
--   * cart_items.variant_id / order_items.variant_id are nullable: legacy rows
--     and variant-less products keep working unchanged.
--   * cart_items keeps line uniqueness through two partial indexes (one
--     null-variant line per product, one line per variant).
--   * quote_cart() and place_order() are redefined with
--     `coalesce(variant.price, product.price)` and validate BOTH stock pools.
--   * restore_order_stock() returns the units to the variant pool as well.
-- =============================================================================

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  name_id text not null check (char_length(btrim(name_id)) between 1 and 40),
  name_en text not null check (char_length(btrim(name_en)) between 1 and 40),
  color_hex text check (color_hex is null or color_hex ~ '^#[0-9A-Fa-f]{6}$'),
  sku text not null,
  price numeric(14, 2) check (price is null or price >= 0),
  stock integer not null default 0 check (stock >= 0),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint product_variants_sku_key unique (sku),
  -- Target of the composite FK on cart_items so a cart line can never mix a
  -- product with another product's variant.
  constraint product_variants_id_product_key unique (id, product_id)
);

comment on table public.product_variants is
  'Owner-managed colour options. price null inherits products.price; stock is a per-variant pool.';
comment on column public.product_variants.price is
  'Optional price override. When null the storefront and quote_cart() use products.price.';

create unique index product_variants_product_name_key
  on public.product_variants (product_id, lower(name_id));

create index product_variants_product_sort_idx
  on public.product_variants (product_id, is_active, sort_order);

create trigger product_variants_set_updated_at
  before update on public.product_variants
  for each row execute function public.set_updated_at();

create table public.variant_images (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.product_variants (id) on delete cascade,
  url text not null,
  alt text,
  sort_order integer not null default 0,
  is_primary boolean not null default false,
  created_at timestamptz not null default now()
);

comment on table public.variant_images is
  'Per-variant photo gallery. The product detail page swaps the gallery when a colour is selected.';

create unique index variant_images_one_primary_idx
  on public.variant_images (variant_id)
  where is_primary;

-- -----------------------------------------------------------------------------
-- Cart / order line links
-- -----------------------------------------------------------------------------
alter table public.cart_items
  add column variant_id uuid,
  add constraint cart_items_variant_product_fkey
    foreign key (variant_id, product_id)
    references public.product_variants (id, product_id)
    on delete cascade;

-- The original full uniqueness cannot stay: the same product may sit in the cart
-- once per colour. Partial indexes cover both shapes (with and without variant).
alter table public.cart_items
  drop constraint cart_items_cart_product_key;

create unique index cart_items_cart_product_null_variant_idx
  on public.cart_items (cart_id, product_id)
  where variant_id is null;

create unique index cart_items_cart_variant_idx
  on public.cart_items (cart_id, variant_id)
  where variant_id is not null;

create index cart_items_variant_idx
  on public.cart_items (variant_id)
  where variant_id is not null;

alter table public.order_items
  add column variant_id uuid references public.product_variants (id) on delete set null,
  add column variant_name text,
  add column variant_sku text;

comment on column public.order_items.variant_name is
  'Immutable colour snapshot (name_id) taken by place_order().';
comment on column public.order_items.variant_sku is
  'Immutable variant SKU snapshot taken by place_order().';

-- -----------------------------------------------------------------------------
-- RLS: variants are public catalogue data (active rows only), mirroring the
-- product_images policy in 0003.
-- -----------------------------------------------------------------------------
alter table public.product_variants enable row level security;
alter table public.variant_images enable row level security;

drop policy if exists product_variants_public_read on public.product_variants;
create policy product_variants_public_read
  on public.product_variants
  for select
  to anon, authenticated
  using (is_active);

drop policy if exists variant_images_public_read on public.variant_images;
create policy variant_images_public_read
  on public.variant_images
  for select
  to anon, authenticated
  using (
    exists (
      select 1
        from public.product_variants v
       where v.id = variant_images.variant_id
         and v.is_active
    )
  );

-- -----------------------------------------------------------------------------
-- restore_order_stock(): also return reserved units to the variant pool.
-- The trigger (orders_restore_stock, 0002) points at this function name, so a
-- `create or replace` is enough.
-- -----------------------------------------------------------------------------
create or replace function public.restore_order_stock()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status in ('cancelled', 'expired')
     and old.status not in ('cancelled', 'expired') then
    -- One order can hold several colours of the same product, so the product
    -- level adjustment is aggregated per product (an UPDATE ... FROM would
    -- otherwise apply an arbitrary single line).
    update public.products p
       set stock = p.stock + agg.qty,
           sold_count = greatest(p.sold_count - agg.qty, 0)
      from (
        select oi.product_id, sum(oi.quantity)::int as qty
          from public.order_items oi
         where oi.order_id = new.id
         group by oi.product_id
      ) agg
     where p.id = agg.product_id;

    update public.product_variants v
       set stock = v.stock + oi.quantity
      from public.order_items oi
     where oi.order_id = new.id
       and oi.variant_id = v.id;

    if new.status = 'cancelled' then
      new.cancelled_at := coalesce(new.cancelled_at, now());
    end if;
  end if;

  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- quote_cart(): same signature/columns as 0004, now priced per variant.
-- -----------------------------------------------------------------------------
create or replace function public.quote_cart(
  p_profile_id uuid,
  p_promo_code text default null,
  p_shipping_vehicle_id uuid default null,
  p_free_shipping_min numeric default 0
)
returns table (
  subtotal numeric,
  discount_total numeric,
  shipping_fee numeric,
  total numeric,
  promo_id uuid,
  promo_code text,
  promo_message text,
  shipping_vehicle_id uuid,
  shipping_vehicle_name_id text,
  shipping_vehicle_name_en text
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_subtotal numeric := 0;
  v_eligible numeric := 0;
  v_discount numeric := 0;
  v_shipping numeric := 0;
  v_promo public.promo_codes%rowtype;
  v_vehicle public.shipping_vehicles%rowtype;
  v_code text := upper(btrim(coalesce(p_promo_code, '')));
  v_message text := 'none';
  v_redemptions integer := 0;
begin
  select coalesce(sum(coalesce(v.price, p.price) * ci.quantity), 0)
    into v_subtotal
    from public.cart_items ci
    join public.carts c on c.id = ci.cart_id
    join public.products p on p.id = ci.product_id
    left join public.product_variants v on v.id = ci.variant_id
   where c.profile_id = p_profile_id
     and p.is_active
     and (ci.variant_id is null or (v.id is not null and v.is_active));

  if p_shipping_vehicle_id is not null then
    select * into v_vehicle
      from public.shipping_vehicles sv
     where sv.id = p_shipping_vehicle_id
       and sv.is_active;
  else
    select * into v_vehicle
      from public.shipping_vehicles sv
     where sv.is_active
     order by sv.sort_order asc, sv.name_id asc
     limit 1;
  end if;

  if v_code <> '' then
    select * into v_promo from public.promo_codes pc where pc.code = v_code;

    if not found then
      v_message := 'promo_not_found';
    elsif not v_promo.is_active then
      v_message := 'promo_inactive';
    elsif now() < v_promo.starts_at then
      v_message := 'promo_not_started';
    elsif now() > v_promo.ends_at then
      v_message := 'promo_expired';
    elsif v_promo.usage_limit is not null and v_promo.used_count >= v_promo.usage_limit then
      v_message := 'promo_exhausted';
    else
      select count(*)
        into v_redemptions
        from public.promo_redemptions pr
       where pr.promo_id = v_promo.id
         and pr.profile_id = p_profile_id;

      if v_redemptions >= v_promo.per_user_limit then
        v_message := 'promo_user_limit';
      elsif v_subtotal < v_promo.min_transaction then
        v_message := 'promo_min_transaction';
      else
        select coalesce(sum(coalesce(v.price, p.price) * ci.quantity), 0)
          into v_eligible
          from public.cart_items ci
          join public.carts c on c.id = ci.cart_id
          join public.products p on p.id = ci.product_id
          left join public.product_variants v on v.id = ci.variant_id
         where c.profile_id = p_profile_id
           and p.is_active
           and (ci.variant_id is null or (v.id is not null and v.is_active))
           and (
             v_promo.scope = 'all'
             or (v_promo.scope = 'product' and p.id = any (v_promo.product_ids))
             or (v_promo.scope = 'category' and p.category_id = any (v_promo.category_ids))
           );

        if v_eligible <= 0 then
          v_message := 'promo_not_applicable';
        else
          if v_promo.discount_type = 'percentage' then
            v_discount := round(v_eligible * v_promo.discount_value / 100, 2);
          else
            v_discount := v_promo.discount_value;
          end if;

          v_discount := least(v_discount, v_eligible);

          if v_promo.max_discount is not null then
            v_discount := least(v_discount, v_promo.max_discount);
          end if;

          v_discount := greatest(v_discount, 0);
          v_message := 'ok';
        end if;
      end if;
    end if;
  end if;

  if v_subtotal <= 0 then
    v_message := 'none';
    v_discount := 0;
    v_shipping := 0;
  elsif v_vehicle.id is not null then
    if p_free_shipping_min > 0 and v_subtotal >= p_free_shipping_min then
      v_shipping := 0;
    else
      v_shipping := coalesce(v_vehicle.fee, 0);
    end if;
  end if;

  return query
    select
      v_subtotal,
      v_discount,
      v_shipping,
      greatest(v_subtotal - v_discount + v_shipping, 0),
      case when v_message = 'ok' then v_promo.id end,
      case when v_message = 'ok' then v_promo.code end,
      v_message,
      v_vehicle.id,
      v_vehicle.name_id,
      v_vehicle.name_en;
end;
$$;

comment on function public.quote_cart(uuid, text, uuid, numeric) is
  'Authoritative cart quote: variant-aware pricing, promo discount, selected active delivery vehicle, free-shipping threshold.';

-- -----------------------------------------------------------------------------
-- place_order(): same signature as 0005, now variant-aware.
-- -----------------------------------------------------------------------------
drop function if exists public.place_order(uuid, uuid, text, text, uuid, numeric, date, text);

create or replace function public.place_order(
  p_profile_id uuid,
  p_address_id uuid,
  p_promo_code text default null,
  p_notes text default null,
  p_shipping_vehicle_id uuid default null,
  p_free_shipping_min numeric default 0,
  p_delivery_date date default null,
  p_delivery_time text default null
)
returns table (
  order_id uuid,
  order_number text,
  subtotal numeric,
  discount_total numeric,
  shipping_fee numeric,
  total numeric
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order_id uuid := gen_random_uuid();
  v_order_number text;
  v_address public.addresses%rowtype;
  v_vehicle public.shipping_vehicles%rowtype;
  v_quote record;
  v_line_count integer := 0;
  v_delivery_enabled boolean := false;
  v_delivery_time text := btrim(coalesce(p_delivery_time, ''));
  v_store_now timestamp := (now() at time zone 'Asia/Jakarta');
  v_store_date date;
  v_store_minutes integer;
  v_slot_minutes integer;
begin
  select count(*)
    into v_line_count
    from public.cart_items ci
    join public.carts c on c.id = ci.cart_id
    join public.products p on p.id = ci.product_id
    left join public.product_variants v on v.id = ci.variant_id
   where c.profile_id = p_profile_id
     and p.is_active
     and (ci.variant_id is null or (v.id is not null and v.is_active));

  if v_line_count = 0 then
    raise exception 'empty_cart';
  end if;

  select *
    into v_address
    from public.addresses a
   where a.id = p_address_id
     and a.profile_id = p_profile_id;

  if not found then
    raise exception 'address_not_found';
  end if;

  if p_shipping_vehicle_id is not null then
    select * into v_vehicle
      from public.shipping_vehicles sv
     where sv.id = p_shipping_vehicle_id
       and sv.is_active;
  else
    select * into v_vehicle
      from public.shipping_vehicles sv
     where sv.is_active
     order by sv.sort_order asc, sv.name_id asc
     limit 1;
  end if;

  if v_vehicle.id is null then
    raise exception 'shipping_vehicle_unavailable';
  end if;

  -- Missing product / hidden product / hidden or detached variant.
  if exists (
    select 1
      from public.cart_items ci
      join public.carts c on c.id = ci.cart_id
      left join public.products p on p.id = ci.product_id
      left join public.product_variants v on v.id = ci.variant_id
     where c.profile_id = p_profile_id
       and (
         p.id is null
         or not p.is_active
         or (ci.variant_id is not null and (v.id is null or not v.is_active))
       )
  ) then
    raise exception 'product_unavailable';
  end if;

  -- Both stock pools are validated inside the transaction that decrements them.
  if exists (
    select 1
      from public.cart_items ci
      join public.carts c on c.id = ci.cart_id
      join public.products p on p.id = ci.product_id
      left join public.product_variants v on v.id = ci.variant_id
     where c.profile_id = p_profile_id
       and (
         p.stock < ci.quantity
         or ci.quantity < greatest(p.min_order, 1)
         or (ci.variant_id is not null and v.stock < ci.quantity)
       )
  ) then
    raise exception 'insufficient_stock';
  end if;

  select coalesce(ds.is_enabled, false)
    into v_delivery_enabled
    from public.delivery_settings ds
   where ds.id = true;

  if not coalesce(v_delivery_enabled, false) then
    raise exception 'delivery_disabled';
  end if;

  if p_delivery_date is null or v_delivery_time = '' then
    raise exception 'delivery_time_required';
  end if;

  if not exists (
    select 1
      from public.delivery_time_slots s
     where s.time_of_day = v_delivery_time
       and s.is_active
  ) then
    raise exception 'delivery_time_unavailable';
  end if;

  v_store_date := v_store_now::date;
  if p_delivery_date < v_store_date or p_delivery_date > v_store_date + 1 then
    raise exception 'delivery_time_unavailable';
  end if;

  if p_delivery_date = v_store_date then
    v_store_minutes :=
      extract(hour from v_store_now)::int * 60 + extract(minute from v_store_now)::int;
    v_slot_minutes :=
      split_part(v_delivery_time, ':', 1)::int * 60 + split_part(v_delivery_time, ':', 2)::int;

    if v_slot_minutes <= v_store_minutes then
      raise exception 'delivery_time_unavailable';
    end if;
  end if;

  select *
    into v_quote
    from public.quote_cart(
      p_profile_id,
      p_promo_code,
      v_vehicle.id,
      p_free_shipping_min
    );

  if coalesce(v_quote.promo_message, 'none') not in ('ok', 'none') then
    raise exception '%', v_quote.promo_message;
  end if;

  v_order_number := public.next_order_number();

  insert into public.orders (
    id,
    order_number,
    profile_id,
    status,
    payment_status,
    subtotal,
    discount_total,
    shipping_fee,
    total,
    promo_id,
    promo_code,
    notes,
    shipping_address,
    shipping_vehicle_id,
    shipping_vehicle_name_id,
    shipping_vehicle_name_en,
    delivery_date,
    delivery_time,
    expires_at
  )
  values (
    v_order_id,
    v_order_number,
    p_profile_id,
    'pending_payment',
    'unpaid',
    v_quote.subtotal,
    v_quote.discount_total,
    v_quote.shipping_fee,
    v_quote.total,
    v_quote.promo_id,
    v_quote.promo_code,
    nullif(btrim(coalesce(p_notes, '')), ''),
    jsonb_build_object(
      'label', v_address.label,
      'recipient_name', v_address.recipient_name,
      'phone', v_address.phone,
      'province', v_address.province,
      'city', v_address.city,
      'district', v_address.district,
      'postal_code', v_address.postal_code,
      'detail', v_address.detail
    ),
    v_vehicle.id,
    v_vehicle.name_id,
    v_vehicle.name_en,
    p_delivery_date,
    v_delivery_time,
    now() + interval '24 hours'
  );

  insert into public.order_items (
    order_id,
    product_id,
    product_name,
    product_slug,
    unit,
    unit_price,
    quantity,
    subtotal,
    image_url,
    variant_id,
    variant_name,
    variant_sku
  )
  select
    v_order_id,
    p.id,
    p.name_id,
    p.slug,
    p.unit,
    coalesce(v.price, p.price),
    ci.quantity,
    coalesce(v.price, p.price) * ci.quantity,
    coalesce(
      (
        select vi.url
          from public.variant_images vi
         where vi.variant_id = v.id
         order by vi.is_primary desc, vi.sort_order asc
         limit 1
      ),
      (
        select pi.url
          from public.product_images pi
         where pi.product_id = p.id
         order by pi.is_primary desc, pi.sort_order asc
         limit 1
      )
    ),
    v.id,
    v.name_id,
    v.sku
  from public.cart_items ci
  join public.carts c on c.id = ci.cart_id
  join public.products p on p.id = ci.product_id
  left join public.product_variants v on v.id = ci.variant_id
  where c.profile_id = p_profile_id
    and (ci.variant_id is null or v.id is not null);

  -- Aggregate per product: the same product may appear once per colour.
  update public.products p
     set stock = p.stock - agg.qty,
         sold_count = p.sold_count + agg.qty
    from (
      select ci.product_id, sum(ci.quantity)::int as qty
        from public.cart_items ci
        join public.carts c on c.id = ci.cart_id
       where c.profile_id = p_profile_id
       group by ci.product_id
    ) agg
   where p.id = agg.product_id;

  update public.product_variants v
     set stock = v.stock - ci.quantity
    from public.cart_items ci
    join public.carts c on c.id = ci.cart_id
   where c.profile_id = p_profile_id
     and ci.variant_id = v.id;

  if v_quote.promo_id is not null then
    insert into public.promo_redemptions (promo_id, profile_id, order_id)
    values (v_quote.promo_id, p_profile_id, v_order_id);

    update public.promo_codes pc
       set used_count = pc.used_count + 1
     where pc.id = v_quote.promo_id;
  end if;

  delete from public.cart_items ci
   using public.carts c
   where ci.cart_id = c.id
     and c.profile_id = p_profile_id;

  return query
    select
      v_order_id,
      v_order_number,
      v_quote.subtotal,
      v_quote.discount_total,
      v_quote.shipping_fee,
      v_quote.total;
end;
$$;

comment on function public.place_order(uuid, uuid, text, text, uuid, numeric, date, text) is
  'Atomic checkout used by POST /api/checkout. Snapshots vehicle, delivery schedule and variant; clears the cart.';
-- <<< END supabase/migrations/0008_product_variants.sql

-- >>> BEGIN supabase/migrations/0009_product_merchandising.sql
-- =============================================================================
-- UD. SINAR DEBORA — 0009 product merchandising fields
-- -----------------------------------------------------------------------------
-- Completes the owner product form: cost price, price/stock unit labels,
-- per-product low stock warning threshold, material type (used by search and
-- the reference catalogue) and a separate "show on website" flag so the owner
-- can keep a product active in the panel but hidden from the storefront.
--
--   * unit stays the base unit (sak, m3, ...). price_unit / stock_unit are
--     optional labels; when null the storefront falls back to `unit`.
--   * is_active  = product is sold at all (checkout refuses inactive products).
--     is_visible = product appears on the public website (catalogue, home,
--     related products, product detail). Hidden products can still be found in
--     the owner panel.
--   * low_stock_threshold replaces the hard-coded `<= 10` warning.
-- =============================================================================

alter table public.products
  add column if not exists cost_price numeric(14, 2)
    check (cost_price is null or cost_price >= 0),
  add column if not exists price_unit text
    check (price_unit is null or char_length(btrim(price_unit)) between 1 and 20),
  add column if not exists stock_unit text
    check (stock_unit is null or char_length(btrim(stock_unit)) between 1 and 20),
  add column if not exists low_stock_threshold integer not null default 10
    check (low_stock_threshold >= 0),
  add column if not exists material_type text
    check (material_type is null or char_length(btrim(material_type)) between 1 and 60),
  add column if not exists is_visible boolean not null default true;

comment on column public.products.cost_price is
  'Optional purchase/cost price. Never shown to customers.';
comment on column public.products.price_unit is
  'Optional price label (per sak, per m3, ...). Null inherits products.unit.';
comment on column public.products.stock_unit is
  'Optional stock label. Null inherits products.unit.';
comment on column public.products.low_stock_threshold is
  'Owner panel warns when stock <= low_stock_threshold.';
comment on column public.products.material_type is
  'Material type (semen, pasir, keramik, ...). Used by owner search and reference catalogue.';
comment on column public.products.is_visible is
  'false keeps an active product hidden from the public website.';

create index if not exists products_material_type_idx
  on public.products (lower(material_type))
  where material_type is not null;
-- <<< END supabase/migrations/0009_product_merchandising.sql

-- >>> BEGIN supabase/migrations/0010_product_variant_details.sql
-- =============================================================================
-- UD. SINAR DEBORA — 0010 product variant details
-- -----------------------------------------------------------------------------
-- Completes the owner variant editor: each variant gets its own description,
-- strike-through price (compare_price) and minimum purchase quantity.
--
--   * compare_price is display-only (cart/orders still use coalesce(price, product.price)).
--   * min_order defaults to 1 so existing rows stay valid.
--   * place_order() is redefined with the same signature so the minimum order
--     check follows the chosen variant (coalesce(variant.min_order, product.min_order)).
--
-- Safe to run after 0008/0009; every statement is additive or replace-only.
-- =============================================================================

alter table public.product_variants
  add column if not exists description text
    check (description is null or char_length(description) <= 2000),
  add column if not exists compare_price numeric(14, 2)
    check (compare_price is null or compare_price >= 0),
  add column if not exists min_order integer not null default 1
    check (min_order >= 1);

comment on column public.product_variants.description is
  'Optional variant-specific description shown on the product page.';
comment on column public.product_variants.compare_price is
  'Strike-through (before-discount) price for this variant. Display only.';
comment on column public.product_variants.min_order is
  'Minimum purchase quantity for this variant (>= 1).';

-- -----------------------------------------------------------------------------
-- place_order(): minimum order follows the variant when one is selected.
-- -----------------------------------------------------------------------------

create or replace function public.place_order(
  p_profile_id uuid,
  p_address_id uuid,
  p_promo_code text default null,
  p_notes text default null,
  p_shipping_vehicle_id uuid default null,
  p_free_shipping_min numeric default 0,
  p_delivery_date date default null,
  p_delivery_time text default null
)
returns table (
  order_id uuid,
  order_number text,
  subtotal numeric,
  discount_total numeric,
  shipping_fee numeric,
  total numeric
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order_id uuid := gen_random_uuid();
  v_order_number text;
  v_address public.addresses%rowtype;
  v_vehicle public.shipping_vehicles%rowtype;
  v_quote record;
  v_line_count integer := 0;
  v_delivery_enabled boolean := false;
  v_delivery_time text := btrim(coalesce(p_delivery_time, ''));
  v_store_now timestamp := (now() at time zone 'Asia/Jakarta');
  v_store_date date;
  v_store_minutes integer;
  v_slot_minutes integer;
begin
  select count(*)
    into v_line_count
    from public.cart_items ci
    join public.carts c on c.id = ci.cart_id
    join public.products p on p.id = ci.product_id
    left join public.product_variants v on v.id = ci.variant_id
   where c.profile_id = p_profile_id
     and p.is_active
     and (ci.variant_id is null or (v.id is not null and v.is_active));

  if v_line_count = 0 then
    raise exception 'empty_cart';
  end if;

  select *
    into v_address
    from public.addresses a
   where a.id = p_address_id
     and a.profile_id = p_profile_id;

  if not found then
    raise exception 'address_not_found';
  end if;

  if p_shipping_vehicle_id is not null then
    select * into v_vehicle
      from public.shipping_vehicles sv
     where sv.id = p_shipping_vehicle_id
       and sv.is_active;
  else
    select * into v_vehicle
      from public.shipping_vehicles sv
     where sv.is_active
     order by sv.sort_order asc, sv.name_id asc
     limit 1;
  end if;

  if v_vehicle.id is null then
    raise exception 'shipping_vehicle_unavailable';
  end if;

  -- Missing product / hidden product / hidden or detached variant.
  if exists (
    select 1
      from public.cart_items ci
      join public.carts c on c.id = ci.cart_id
      left join public.products p on p.id = ci.product_id
      left join public.product_variants v on v.id = ci.variant_id
     where c.profile_id = p_profile_id
       and (
         p.id is null
         or not p.is_active
         or (ci.variant_id is not null and (v.id is null or not v.is_active))
       )
  ) then
    raise exception 'product_unavailable';
  end if;

  -- Both stock pools are validated inside the transaction that decrements them.
  if exists (
    select 1
      from public.cart_items ci
      join public.carts c on c.id = ci.cart_id
      join public.products p on p.id = ci.product_id
      left join public.product_variants v on v.id = ci.variant_id
     where c.profile_id = p_profile_id
       and (
         p.stock < ci.quantity
         or ci.quantity < greatest(coalesce(v.min_order, p.min_order), 1)
         or (ci.variant_id is not null and v.stock < ci.quantity)
       )
  ) then
    raise exception 'insufficient_stock';
  end if;

  select coalesce(ds.is_enabled, false)
    into v_delivery_enabled
    from public.delivery_settings ds
   where ds.id = true;

  if not coalesce(v_delivery_enabled, false) then
    raise exception 'delivery_disabled';
  end if;

  if p_delivery_date is null or v_delivery_time = '' then
    raise exception 'delivery_time_required';
  end if;

  if not exists (
    select 1
      from public.delivery_time_slots s
     where s.time_of_day = v_delivery_time
       and s.is_active
  ) then
    raise exception 'delivery_time_unavailable';
  end if;

  v_store_date := v_store_now::date;
  if p_delivery_date < v_store_date or p_delivery_date > v_store_date + 1 then
    raise exception 'delivery_time_unavailable';
  end if;

  if p_delivery_date = v_store_date then
    v_store_minutes :=
      extract(hour from v_store_now)::int * 60 + extract(minute from v_store_now)::int;
    v_slot_minutes :=
      split_part(v_delivery_time, ':', 1)::int * 60 + split_part(v_delivery_time, ':', 2)::int;

    if v_slot_minutes <= v_store_minutes then
      raise exception 'delivery_time_unavailable';
    end if;
  end if;

  select *
    into v_quote
    from public.quote_cart(
      p_profile_id,
      p_promo_code,
      v_vehicle.id,
      p_free_shipping_min
    );

  if coalesce(v_quote.promo_message, 'none') not in ('ok', 'none') then
    raise exception '%', v_quote.promo_message;
  end if;

  v_order_number := public.next_order_number();

  insert into public.orders (
    id,
    order_number,
    profile_id,
    status,
    payment_status,
    subtotal,
    discount_total,
    shipping_fee,
    total,
    promo_id,
    promo_code,
    notes,
    shipping_address,
    shipping_vehicle_id,
    shipping_vehicle_name_id,
    shipping_vehicle_name_en,
    delivery_date,
    delivery_time,
    expires_at
  )
  values (
    v_order_id,
    v_order_number,
    p_profile_id,
    'pending_payment',
    'unpaid',
    v_quote.subtotal,
    v_quote.discount_total,
    v_quote.shipping_fee,
    v_quote.total,
    v_quote.promo_id,
    v_quote.promo_code,
    nullif(btrim(coalesce(p_notes, '')), ''),
    jsonb_build_object(
      'label', v_address.label,
      'recipient_name', v_address.recipient_name,
      'phone', v_address.phone,
      'province', v_address.province,
      'city', v_address.city,
      'district', v_address.district,
      'postal_code', v_address.postal_code,
      'detail', v_address.detail
    ),
    v_vehicle.id,
    v_vehicle.name_id,
    v_vehicle.name_en,
    p_delivery_date,
    v_delivery_time,
    now() + interval '24 hours'
  );

  insert into public.order_items (
    order_id,
    product_id,
    product_name,
    product_slug,
    unit,
    unit_price,
    quantity,
    subtotal,
    image_url,
    variant_id,
    variant_name,
    variant_sku
  )
  select
    v_order_id,
    p.id,
    p.name_id,
    p.slug,
    p.unit,
    coalesce(v.price, p.price),
    ci.quantity,
    coalesce(v.price, p.price) * ci.quantity,
    coalesce(
      (
        select vi.url
          from public.variant_images vi
         where vi.variant_id = v.id
         order by vi.is_primary desc, vi.sort_order asc
         limit 1
      ),
      (
        select pi.url
          from public.product_images pi
         where pi.product_id = p.id
         order by pi.is_primary desc, pi.sort_order asc
         limit 1
      )
    ),
    v.id,
    v.name_id,
    v.sku
  from public.cart_items ci
  join public.carts c on c.id = ci.cart_id
  join public.products p on p.id = ci.product_id
  left join public.product_variants v on v.id = ci.variant_id
  where c.profile_id = p_profile_id
    and (ci.variant_id is null or v.id is not null);

  -- Aggregate per product: the same product may appear once per colour.
  update public.products p
     set stock = p.stock - agg.qty,
         sold_count = p.sold_count + agg.qty
    from (
      select ci.product_id, sum(ci.quantity)::int as qty
        from public.cart_items ci
        join public.carts c on c.id = ci.cart_id
       where c.profile_id = p_profile_id
       group by ci.product_id
    ) agg
   where p.id = agg.product_id;

  update public.product_variants v
     set stock = v.stock - ci.quantity
    from public.cart_items ci
    join public.carts c on c.id = ci.cart_id
   where c.profile_id = p_profile_id
     and ci.variant_id = v.id;

  if v_quote.promo_id is not null then
    insert into public.promo_redemptions (promo_id, profile_id, order_id)
    values (v_quote.promo_id, p_profile_id, v_order_id);

    update public.promo_codes pc
       set used_count = pc.used_count + 1
     where pc.id = v_quote.promo_id;
  end if;

  delete from public.cart_items ci
   using public.carts c
   where ci.cart_id = c.id
     and c.profile_id = p_profile_id;

  return query
    select
      v_order_id,
      v_order_number,
      v_quote.subtotal,
      v_quote.discount_total,
      v_quote.shipping_fee,
      v_quote.total;
end;
$$;

comment on function public.place_order(uuid, uuid, text, text, uuid, numeric, date, text) is
  'Atomic checkout used by POST /api/checkout. Snapshots vehicle, delivery schedule and variant; clears the cart.';
-- <<< END supabase/migrations/0010_product_variant_details.sql

-- >>> BEGIN supabase/migrations/0011_dynamic_categories.sql
-- =============================================================================
-- UD. SINAR DEBORA — 0011 dynamic categories
-- -----------------------------------------------------------------------------
-- The owner creates categories straight from the Tambah Produk form
-- (`POST /api/admin/categories`). To keep two simultaneous requests from
-- storing the same category twice, category names are unique regardless of
-- letter case and surrounding whitespace:
--
--   * pre-existing case-insensitive duplicates are merged into the keeper row
--     (products pointing at a duplicate are re-pointed first);
--   * `categories_name_ci_key` enforces `lower(btrim(name_id))` uniqueness.
--
-- `products.category_id` already references `categories(id) on delete restrict`
-- (0001), so a category that is still used by a product cannot be deleted.
-- Slugs keep `categories_slug_key`; the admin service appends `-2`, `-3`, ...
-- when a slug is already taken.
-- =============================================================================

with ranked as (
  select
    id,
    first_value(id) over (
      partition by lower(btrim(name_id))
      order by sort_order asc, created_at asc, id asc
    ) as keeper_id
  from public.categories
)
update public.products p
   set category_id = r.keeper_id
  from ranked r
 where p.category_id = r.id
   and r.id <> r.keeper_id;

with ranked as (
  select
    id,
    first_value(id) over (
      partition by lower(btrim(name_id))
      order by sort_order asc, created_at asc, id asc
    ) as keeper_id
  from public.categories
)
delete from public.categories c
 using ranked r
 where c.id = r.id
   and r.id <> r.keeper_id;

create unique index if not exists categories_name_ci_key
  on public.categories (lower(btrim(name_id)));

comment on index public.categories_name_ci_key is
  'Category names are unique regardless of letter case/whitespace; the admin form creates categories inline.';
-- <<< END supabase/migrations/0011_dynamic_categories.sql
