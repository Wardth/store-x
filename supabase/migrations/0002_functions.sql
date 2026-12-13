-- =============================================================================
-- Bangun Jaya — 0002 functions & triggers
-- -----------------------------------------------------------------------------
--   * set_updated_at()                 — keeps updated_at honest
--   * ensure_profile_cart()            — one cart per profile
--   * enforce_single_default_address() — at most one default address per buyer
--   * next_order_number()              — BJ-YYYYMMDD-NNNN
--   * restore_order_stock()            — returns stock when an order is cancelled
--   * quote_cart()                     — authoritative price/discount/shipping quote
--   * place_order()                    — atomic checkout
-- =============================================================================

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create trigger categories_set_updated_at
  before update on public.categories
  for each row execute function public.set_updated_at();

create trigger products_set_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

create trigger carts_set_updated_at
  before update on public.carts
  for each row execute function public.set_updated_at();

create trigger cart_items_set_updated_at
  before update on public.cart_items
  for each row execute function public.set_updated_at();

create trigger addresses_set_updated_at
  before update on public.addresses
  for each row execute function public.set_updated_at();

create trigger promo_codes_set_updated_at
  before update on public.promo_codes
  for each row execute function public.set_updated_at();

create trigger orders_set_updated_at
  before update on public.orders
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Every new profile gets a cart immediately, so `ensureCartId()` never has to
-- race the trigger (src/services/cart.service.ts documents this behaviour).
-- -----------------------------------------------------------------------------
create or replace function public.ensure_profile_cart()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.carts (profile_id)
  values (new.id)
  on conflict (profile_id) do nothing;
  return new;
end;
$$;

create trigger profiles_create_cart
  after insert on public.profiles
  for each row execute function public.ensure_profile_cart();

-- -----------------------------------------------------------------------------
-- A buyer can only have one default address. The application unsets the previous
-- default, but this trigger keeps the invariant even for manual SQL edits.
-- -----------------------------------------------------------------------------
create or replace function public.enforce_single_default_address()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.is_default then
    update public.addresses
       set is_default = false
     where profile_id = new.profile_id
       and id <> new.id
       and is_default;
  end if;
  return new;
end;
$$;

create trigger addresses_single_default
  before insert or update of is_default on public.addresses
  for each row execute function public.enforce_single_default_address();

-- -----------------------------------------------------------------------------
-- Human friendly, gap-free-enough order numbers: BJ-20241211-0042
-- -----------------------------------------------------------------------------
create sequence if not exists public.order_number_seq start 1000;

create or replace function public.next_order_number()
returns text
language sql
volatile
as $$
  select 'BJ-' || to_char(now(), 'YYYYMMDD') || '-' || lpad(nextval('public.order_number_seq')::text, 4, '0');
$$;

-- -----------------------------------------------------------------------------
-- Cancelling or expiring an order returns the reserved units to stock and rolls
-- the sold counter back so "popular" sorting stays truthful. Guarded on the old
-- status so a cancel-after-expire (Midtrans `deny`, `cancel`, `refund`) cannot
-- restore the same units twice.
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
    update public.products p
       set stock = p.stock + oi.quantity,
           sold_count = greatest(p.sold_count - oi.quantity, 0)
      from public.order_items oi
     where oi.order_id = new.id
       and p.id = oi.product_id;

    if new.status = 'cancelled' then
      new.cancelled_at := coalesce(new.cancelled_at, now());
    end if;
  end if;

  return new;
end;
$$;

create trigger orders_restore_stock
  before update of status on public.orders
  for each row execute function public.restore_order_stock();

-- -----------------------------------------------------------------------------
-- quote_cart()
-- Authoritative quote for the cart. Returned `promo_message` values are mapped to
-- i18n keys in src/services/promo.service.ts (PROMO_MESSAGE_KEYS):
--   none | ok | promo_not_found | promo_inactive | promo_not_started |
--   promo_expired | promo_exhausted | promo_user_limit | promo_min_transaction |
--   promo_not_applicable
-- -----------------------------------------------------------------------------
create or replace function public.quote_cart(
  p_profile_id uuid,
  p_promo_code text default null,
  p_shipping_fee numeric default 0,
  p_free_shipping_min numeric default 0
)
returns table (
  subtotal numeric,
  discount_total numeric,
  shipping_fee numeric,
  total numeric,
  promo_id uuid,
  promo_code text,
  promo_message text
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
  v_code text := upper(btrim(coalesce(p_promo_code, '')));
  v_message text := 'none';
  v_redemptions integer := 0;
begin
  select coalesce(sum(p.price * ci.quantity), 0)
    into v_subtotal
    from public.cart_items ci
    join public.carts c on c.id = ci.cart_id
    join public.products p on p.id = ci.product_id
   where c.profile_id = p_profile_id
     and p.is_active;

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
        -- Only the items covered by the promo scope earn the discount.
        select coalesce(sum(p.price * ci.quantity), 0)
          into v_eligible
          from public.cart_items ci
          join public.carts c on c.id = ci.cart_id
          join public.products p on p.id = ci.product_id
         where c.profile_id = p_profile_id
           and p.is_active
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
  elsif p_free_shipping_min > 0 and v_subtotal >= p_free_shipping_min then
    v_shipping := 0;
  else
    v_shipping := coalesce(p_shipping_fee, 0);
  end if;

  return query
    select
      v_subtotal,
      v_discount,
      v_shipping,
      greatest(v_subtotal - v_discount + v_shipping, 0),
      case when v_message = 'ok' then v_promo.id end,
      case when v_message = 'ok' then v_promo.code end,
      v_message;
end;
$$;

-- -----------------------------------------------------------------------------
-- place_order()
-- Atomic checkout: validates address + stock, snapshots prices, reserves stock,
-- records the promo redemption and empties the cart in a single transaction.
-- Errors raised here are mapped to typed AppErrors in
-- src/services/order.service.ts (mapOrderError):
--   empty_cart | address_not_found | product_unavailable | insufficient_stock |
--   promo_* (see quote_cart)
-- -----------------------------------------------------------------------------
create or replace function public.place_order(
  p_profile_id uuid,
  p_address_id uuid,
  p_promo_code text default null,
  p_notes text default null,
  p_shipping_fee numeric default 0,
  p_free_shipping_min numeric default 0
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
  v_quote record;
  v_line_count integer := 0;
begin
  -- Cart must contain at least one purchasable line.
  select count(*)
    into v_line_count
    from public.cart_items ci
    join public.carts c on c.id = ci.cart_id
    join public.products p on p.id = ci.product_id
   where c.profile_id = p_profile_id
     and p.is_active;

  if v_line_count = 0 then
    raise exception 'empty_cart';
  end if;

  -- The address must belong to the buyer.
  select *
    into v_address
    from public.addresses a
   where a.id = p_address_id
     and a.profile_id = p_profile_id;

  if not found then
    raise exception 'address_not_found';
  end if;

  -- Deactivated or deleted products block the checkout.
  if exists (
    select 1
      from public.cart_items ci
      join public.carts c on c.id = ci.cart_id
      left join public.products p on p.id = ci.product_id
     where c.profile_id = p_profile_id
       and (p.id is null or not p.is_active)
  ) then
    raise exception 'product_unavailable';
  end if;

  -- Stock is validated inside the same transaction that decrements it.
  if exists (
    select 1
      from public.cart_items ci
      join public.carts c on c.id = ci.cart_id
      join public.products p on p.id = ci.product_id
     where c.profile_id = p_profile_id
       and (p.stock < ci.quantity or ci.quantity < greatest(p.min_order, 1))
  ) then
    raise exception 'insufficient_stock';
  end if;

  select *
    into v_quote
    from public.quote_cart(
      p_profile_id,
      p_promo_code,
      p_shipping_fee,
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
    image_url
  )
  select
    v_order_id,
    p.id,
    p.name_id,
    p.slug,
    p.unit,
    p.price,
    ci.quantity,
    p.price * ci.quantity,
    (
      select pi.url
        from public.product_images pi
       where pi.product_id = p.id
       order by pi.is_primary desc, pi.sort_order asc
       limit 1
    )
  from public.cart_items ci
  join public.carts c on c.id = ci.cart_id
  join public.products p on p.id = ci.product_id
  where c.profile_id = p_profile_id;

  -- Reserve stock and bump the sales counter.
  update public.products p
     set stock = p.stock - ci.quantity,
         sold_count = p.sold_count + ci.quantity
    from public.cart_items ci
    join public.carts c on c.id = ci.cart_id
   where c.profile_id = p_profile_id
     and p.id = ci.product_id;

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

comment on function public.place_order(uuid, uuid, text, text, numeric, numeric) is
  'Atomic checkout used by POST /api/checkout. Clears the cart on success.';
