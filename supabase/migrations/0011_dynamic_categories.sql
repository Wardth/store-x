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
