-- =============================================================================
-- UD. SINAR DEBORA — 0005 delivery schedule
-- -----------------------------------------------------------------------------
-- The owner controls whether delivery is enabled and which daily hours are
-- offered. Checkout picks an available slot and `place_order()` snapshots the
-- chosen date/time into the order.
-- =============================================================================

create table public.delivery_settings (
  id boolean primary key default true check (id),
  is_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

comment on table public.delivery_settings is
  'Singleton row (id = true) holding the owner-managed global delivery switch.';

insert into public.delivery_settings (id, is_enabled)
values (true, true)
on conflict (id) do nothing;

create trigger delivery_settings_set_updated_at
  before update on public.delivery_settings
  for each row execute function public.set_updated_at();

create table public.delivery_time_slots (
  id uuid primary key default gen_random_uuid(),
  time_of_day text not null check (time_of_day ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint delivery_time_slots_time_unique unique (time_of_day)
);

comment on table public.delivery_time_slots is
  'Owner-managed daily delivery hours (store timezone Asia/Jakarta). Passed hours are hidden at checkout.';

create trigger delivery_time_slots_set_updated_at
  before update on public.delivery_time_slots
  for each row execute function public.set_updated_at();

insert into public.delivery_time_slots (time_of_day, sort_order, is_active)
values
  ('08:00', 1, true),
  ('10:00', 2, true),
  ('13:00', 3, true),
  ('16:00', 4, true)
on conflict (time_of_day) do nothing;

alter table public.orders
  add column delivery_date date,
  add column delivery_time text check (
    delivery_time is null or delivery_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
  );

comment on column public.orders.delivery_date is
  'Store-local delivery date chosen at checkout (snapshot).';
comment on column public.orders.delivery_time is
  'Daily delivery slot HH:MM chosen at checkout (snapshot).';

create index delivery_time_slots_active_sort_idx
  on public.delivery_time_slots (is_active, sort_order);
create index orders_delivery_date_idx
  on public.orders (delivery_date)
  where delivery_date is not null;

alter table public.delivery_settings enable row level security;
alter table public.delivery_time_slots enable row level security;

-- Both tables are read/written exclusively through the service-role server
-- client, so no anon/authenticated policies are created (deny-all by default).

-- Replace the vehicle-aware signature with the schedule-aware version.
drop function if exists public.place_order(uuid, uuid, text, text, uuid, numeric);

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

comment on function public.place_order(uuid, uuid, text, text, uuid, numeric, date, text) is
  'Atomic checkout used by POST /api/checkout. Snapshots vehicle + delivery schedule and clears the cart.';
