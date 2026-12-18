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
