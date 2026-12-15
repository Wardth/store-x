-- =============================================================================
-- Bangun Jaya — 0007 product image storage bucket
-- -----------------------------------------------------------------------------
-- Creates the public `products` bucket used by /api/admin/products/images and
-- allows public read so next/image can render uploaded photos. Guarded with
-- to_regclass so `npm run test:db` (PGlite, no Supabase storage schema) is a
-- clean no-op.
-- =============================================================================

do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public)
    values ('products', 'products', true)
    on conflict (id) do update set public = true;
  end if;

  if to_regclass('storage.objects') is not null then
    execute 'drop policy if exists "products_public_read" on storage.objects';
    execute 'create policy "products_public_read" on storage.objects for select to public using (bucket_id = ''products'')';
  end if;
end
$$;
