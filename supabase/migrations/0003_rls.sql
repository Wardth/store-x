-- =============================================================================
-- Bangun Jaya — 0003 row level security
-- -----------------------------------------------------------------------------
-- The storefront never talks to PostgREST with a buyer token: every buyer query
-- goes through the Next.js server using the service-role key (which bypasses
-- RLS). Therefore:
--   * Catalog tables get explicit public-read policies (they are safe to expose
--     and `tryGetCatalogClient()` may use the anon key).
--   * Every private table gets RLS enabled with NO policy, i.e. deny-all for
--     anon/authenticated roles. Only the service role can read buyer data.
-- =============================================================================

alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.product_images enable row level security;
alter table public.carts enable row level security;
alter table public.cart_items enable row level security;
alter table public.addresses enable row level security;
alter table public.promo_codes enable row level security;
alter table public.promo_redemptions enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.auth_otps enable row level security;
alter table public.auth_sessions enable row level security;

-- -----------------------------------------------------------------------------
-- Public catalog (read-only, active rows only)
-- -----------------------------------------------------------------------------
drop policy if exists categories_public_read on public.categories;
create policy categories_public_read
  on public.categories
  for select
  to anon, authenticated
  using (is_active);

drop policy if exists products_public_read on public.products;
create policy products_public_read
  on public.products
  for select
  to anon, authenticated
  using (is_active);

drop policy if exists product_images_public_read on public.product_images;
create policy product_images_public_read
  on public.product_images
  for select
  to anon, authenticated
  using (
    exists (
      select 1
        from public.products p
       where p.id = product_images.product_id
         and p.is_active
    )
  );

drop policy if exists promo_codes_public_read on public.promo_codes;
create policy promo_codes_public_read
  on public.promo_codes
  for select
  to anon, authenticated
  using (
    is_active
    and starts_at <= now()
    and ends_at >= now()
  );

-- -----------------------------------------------------------------------------
-- Private tables — intentionally no policies.
-- Add owner-scoped policies here only if the app starts using Supabase Auth
-- (auth.uid()) instead of the custom OTP session in src/lib/session.ts.
-- -----------------------------------------------------------------------------
comment on table public.profiles is
  'RLS deny-all for anon/authenticated: read/written exclusively by the server via the service role.';
comment on table public.orders is
  'RLS deny-all for anon/authenticated. Buyer access is scoped by profile_id in src/services/order.service.ts.';
comment on table public.auth_sessions is
  'Opaque HMAC session tokens (src/lib/session.ts). Never exposed to the browser.';
