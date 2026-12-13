-- =============================================================================
-- Bangun Jaya — 0004 delivery vehicles
-- -----------------------------------------------------------------------------
-- The owner manages a small fleet (small/large car). Checkout selects one
-- active vehicle and `place_order()` snapshots its name and fee into the order.
-- =============================================================================

create table public.shipping_vehicles (
  id uuid primary key default gen_random_uuid(),
  name_id text not null check (char_length(btrim(name_id)) between 1 and 60),
  name_en text not null check (char_length(btrim(name_en)) between 1 and 60),
  description_id text check (description_id is null or char_length(description_id) <= 160),
  description_en text check (description_en is null or char_length(description_en) <= 160),
  fee numeric(14, 2) not null default 0 check (fee >= 0),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.shipping_vehicles is
  'Owner-managed delivery fleet shown as checkout options. The free-shipping threshold still applies.';

create trigger shipping_vehicles_set_updated_at
  before update on public.shipping_vehicles
  for each row execute function public.set_updated_at();

insert into public.shipping_vehicles
  (id, name_id, name_en, description_id, description_en, fee, sort_order, is_active)
values
  (
    '11111111-1111-4111-8111-111111111111',
    'Mobil Kecil',
    'Small Car',
    'Cocok untuk material ringan hingga 1 ton, muat di gang sempit.',
    'Best for light materials up to 1 tonne, fits narrow alleys.',
    50000,
    1,
    true
  ),
  (
    '22222222-2222-4222-8222-222222222222',
    'Mobil Besar',
    'Large Car',
    'Untuk material berat hingga 5 ton seperti pasir, bata, dan besi.',
    'For heavy materials up to 5 tonnes such as sand, bricks, and rebar.',
    150000,
    2,
    true
  )
on conflict (id) do update set
  name_id = excluded.name_id,
  name_en = excluded.name_en,
  description_id = excluded.description_id,
  description_en = excluded.description_en,
  fee = excluded.fee,
  sort_order = excluded.sort_order,
  is_active = excluded.is_active,
  updated_at = now();

alter table public.orders
  add column shipping_vehicle_id uuid references public.shipping_vehicles (id) on delete set null,
  add column shipping_vehicle_name_id text,
  add column shipping_vehicle_name_en text;

comment on column public.orders.shipping_vehicle_id is
  'Vehicle selected at checkout; the name columns are immutable display snapshots.';

create index orders_shipping_vehicle_idx on public.orders (shipping_vehicle_id);
create index shipping_vehicles_active_sort_idx on public.shipping_vehicles (is_active, sort_order);

alter table public.shipping_vehicles enable row level security;

drop policy if exists shipping_vehicles_public_read on public.shipping_vehicles;
create policy shipping_vehicles_public_read
  on public.shipping_vehicles
  for select
  to anon, authenticated
  using (is_active);

-- Replace the original quote/place signatures with vehicle-aware versions.
drop function if exists public.quote_cart(uuid, text, numeric, numeric);
drop function if exists public.place_order(uuid, uuid, text, text, numeric, numeric);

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
  select coalesce(sum(p.price * ci.quantity), 0)
    into v_subtotal
    from public.cart_items ci
    join public.carts c on c.id = ci.cart_id
    join public.products p on p.id = ci.product_id
   where c.profile_id = p_profile_id
     and p.is_active;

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


create or replace function public.place_order(
  p_profile_id uuid,
  p_address_id uuid,
  p_promo_code text default null,
  p_notes text default null,
  p_shipping_vehicle_id uuid default null,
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
  v_vehicle public.shipping_vehicles%rowtype;
  v_quote record;
  v_line_count integer := 0;
begin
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

comment on function public.quote_cart(uuid, text, uuid, numeric) is
  'Authoritative cart quote: promo discount, selected active delivery vehicle, free-shipping threshold.';

comment on function public.place_order(uuid, uuid, text, text, uuid, numeric) is
  'Atomic checkout used by POST /api/checkout. Snapshots the selected vehicle and clears the cart.';

