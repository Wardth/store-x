-- =============================================================================
-- UD. SINAR DEBORA — seed data (development / demo)
-- -----------------------------------------------------------------------------
-- Applied by `supabase db reset`. Idempotent: safe to run more than once.
-- Product images are intentionally omitted — next.config.mjs only whitelists
-- Supabase Storage hosts, so the UI falls back to its placeholder thumbnail.
-- Add rows to public.product_images once a Storage bucket exists.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Categories
-- -----------------------------------------------------------------------------
insert into public.categories (slug, name_id, name_en, description_id, description_en, icon, sort_order)
values
  (
    'semen-beton',
    'Semen & Beton',
    'Cement & Concrete',
    'Semen Portland, mortar, dan campuran beton siap pakai.',
    'Portland cement, mortar and ready-mix concrete.',
    'Package',
    1
  ),
  (
    'besi-baja',
    'Besi & Baja',
    'Steel & Rebar',
    'Besi beton, wiremesh, dan profil baja ringan.',
    'Rebar, wiremesh and light steel profiles.',
    'Ruler',
    2
  ),
  (
    'pasir-batu',
    'Pasir & Batu',
    'Sand & Stone',
    'Pasir pasang, pasir beton, batu kali, dan split.',
    'Masonry sand, concrete sand, river stone and gravel.',
    'Mountain',
    3
  ),
  (
    'bata-blok',
    'Bata & Blok',
    'Brick & Block',
    'Bata merah, batako, dan hebel AAC.',
    'Red brick, concrete block and AAC panels.',
    'Grid2X2',
    4
  ),
  (
    'cat-finishing',
    'Cat & Finishing',
    'Paint & Finishing',
    'Cat tembok, cat kayu, dan bahan finishing.',
    'Wall paint, wood paint and finishing materials.',
    'Paintbrush',
    5
  ),
  (
    'keramik-granit',
    'Keramik & Granit',
    'Tiles & Granite',
    'Keramik lantai, keramik dinding, dan granit tile.',
    'Floor tiles, wall tiles and granite tiles.',
    'LayoutGrid',
    6
  )
on conflict (slug) do nothing;

-- -----------------------------------------------------------------------------
-- Delivery vehicles (managed from /admin/shipping)
-- -----------------------------------------------------------------------------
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

-- -----------------------------------------------------------------------------
-- Delivery settings & time slots (managed from /admin/shipping)
-- -----------------------------------------------------------------------------
insert into public.delivery_settings (id, is_enabled)
values (true, true)
on conflict (id) do nothing;

insert into public.delivery_time_slots (time_of_day, sort_order, is_active)
values
  ('08:00', 1, true),
  ('10:00', 2, true),
  ('13:00', 3, true),
  ('16:00', 4, true)
on conflict (time_of_day) do nothing;

-- -----------------------------------------------------------------------------
-- Products
-- Prices are whole IDR rupiah to match storeConfig.currency.
-- -----------------------------------------------------------------------------
insert into public.products (
  category_id, sku, slug, name_id, name_en,
  description_id, description_en,
  price, compare_at_price, unit, stock, min_order, brand,
  is_active, is_featured, sold_count
)
values
  (
    (select id from public.categories where slug = 'semen-beton'),
    'SMN-TRD-50',
    'semen-portland-tiga-roda-50-kg',
    'Semen Portland Tiga Roda 50 kg',
    'Tiga Roda Portland Cement 50 kg',
    'Semen Portland komposit kemasan 50 kg, cocok untuk cor, plester, dan pasangan bata. Kuat tekan tinggi dan mudah diaplikasikan.',
    'Composite Portland cement in 50 kg bags for casting, plastering and brickwork. High compressive strength and easy to work with.',
    68500, 72000, 'sak', 480, 5, 'Tiga Roda', true, true, 128
  ),
  (
    (select id from public.categories where slug = 'semen-beton'),
    'SMN-GRS-40',
    'semen-gresik-40-kg',
    'Semen Gresik 40 kg',
    'Gresik Cement 40 kg',
    'Semen Portland tipe I kemasan 40 kg untuk pekerjaan struktur umum dan pasangan.',
    'Type I Portland cement, 40 kg bag, for general structural and masonry work.',
    55000, null, 'sak', 320, 10, 'Semen Gresik', true, false, 96
  ),
  (
    (select id from public.categories where slug = 'besi-baja'),
    'BSI-PLS-08',
    'besi-beton-polos-8-mm-sni',
    'Besi Beton Polos 8 mm SNI (12 m)',
    'Plain Rebar 8 mm SNI (12 m)',
    'Besi beton polos diameter 8 mm panjang 12 meter, bersertifikat SNI untuk kolom dan sloof rumah tinggal.',
    'Plain rebar 8 mm diameter, 12 metre length, SNI certified for columns and house foundations.',
    92000, 98000, 'batang', 240, 5, 'Krakatau Steel', true, false, 210
  ),
  (
    (select id from public.categories where slug = 'besi-baja'),
    'BSI-ULR-13',
    'besi-beton-ulir-13-mm-sni',
    'Besi Beton Ulir 13 mm SNI (12 m)',
    'Deformed Rebar 13 mm SNI (12 m)',
    'Besi beton ulir D13 panjang 12 meter untuk struktur bertulang dengan daya lekat beton lebih baik.',
    'Deformed rebar D13, 12 metre length, for reinforced structures with better concrete bonding.',
    215000, 232000, 'batang', 150, 2, 'Krakatau Steel', true, true, 74
  ),
  (
    (select id from public.categories where slug = 'pasir-batu'),
    'PSR-PSG-01',
    'pasir-pasang-cimangkok-1-m3',
    'Pasir Pasang Cimangkok 1 m3',
    'Cimangkok Masonry Sand 1 m3',
    'Pasir pasang berkualitas dengan kadar lumpur rendah, ideal untuk plesteran dan pasangan bata.',
    'Quality masonry sand with low silt content, ideal for plastering and brickwork.',
    385000, null, 'm3', 60, 1, 'UD. SINAR DEBORA', true, false, 45
  ),
  (
    (select id from public.categories where slug = 'pasir-batu'),
    'BTU-KLI-01',
    'batu-kali-belah-1-m3',
    'Batu Kali Belah 1 m3',
    'Split River Stone 1 m3',
    'Batu kali belah ukuran 10-20 cm untuk pondasi menerus dan penahan tanah.',
    'River stone, 10-20 cm, for strip foundations and retaining walls.',
    420000, null, 'm3', 48, 1, 'UD. SINAR DEBORA', true, false, 31
  )
on conflict (slug) do nothing;

insert into public.products (
  category_id, sku, slug, name_id, name_en,
  description_id, description_en,
  price, compare_at_price, unit, stock, min_order, brand,
  is_active, is_featured, sold_count
)
values
  (
    (select id from public.categories where slug = 'bata-blok'),
    'BTA-MRH-JMB',
    'bata-merah-press-jumbo',
    'Bata Merah Press Jumbo',
    'Jumbo Pressed Red Brick',
    'Bata merah press ukuran jumbo dengan dimensi seragam sehingga menghemat mortar pasangan.',
    'Jumbo pressed red brick with uniform dimensions to reduce mortar usage.',
    1400, 1600, 'buah', 8000, 100, 'UD. SINAR DEBORA', true, false, 5400
  ),
  (
    (select id from public.categories where slug = 'bata-blok'),
    'BTK-SMN-4020',
    'batako-semen-40x20x10',
    'Batako Semen 40 x 20 x 10 cm',
    'Cement Block 40 x 20 x 10 cm',
    'Batako press mesin ukuran 40 x 20 x 10 cm, kuat dan presisi untuk dinding non-struktural.',
    'Machine-pressed cement block, 40 x 20 x 10 cm, strong and precise for non-structural walls.',
    4200, null, 'buah', 2400, 50, 'UD. SINAR DEBORA', true, false, 1860
  ),
  (
    (select id from public.categories where slug = 'bata-blok'),
    'HBL-AAC-75',
    'hebel-aac-75-mm',
    'Hebel AAC 7,5 x 20 x 60 cm',
    'AAC Block 7.5 x 20 x 60 cm',
    'Blok beton aerasi ringan, cepat dipasang dan memberi isolasi panas yang baik.',
    'Lightweight aerated concrete block, fast to install with good thermal insulation.',
    9800, 10500, 'buah', 1200, 10, 'Citicon', true, false, 640
  ),
  (
    (select id from public.categories where slug = 'cat-finishing'),
    'CAT-DLX-PNT25',
    'cat-tembok-dulux-pentalite-25-kg',
    'Cat Tembok Dulux Pentalite 25 kg',
    'Dulux Pentalite Wall Paint 25 kg',
    'Cat tembok interior dan eksterior berbahan dasar air, daya tutup baik, dan rendah bau.',
    'Water-based interior and exterior wall paint with good coverage and low odour.',
    745000, 799000, 'dus', 90, 1, 'Dulux', true, true, 58
  ),
  (
    (select id from public.categories where slug = 'cat-finishing'),
    'CAT-AVT-KYU1',
    'cat-kayu-avitex-1-kg',
    'Cat Kayu & Besi Avitex 1 kg',
    'Avitex Wood & Metal Paint 1 kg',
    'Cat enamel untuk kayu dan besi, hasil akhir mengkilap dan tahan cuaca.',
    'Enamel paint for wood and metal with a glossy, weather-resistant finish.',
    68000, null, 'dus', 120, 2, 'Avitex', true, false, 87
  ),
  (
    (select id from public.categories where slug = 'keramik-granit'),
    'KRM-RMN-6060',
    'keramik-lantai-roman-60x60-putih',
    'Keramik Lantai Roman 60 x 60 cm Putih',
    'Roman Floor Tile 60 x 60 cm White',
    'Keramik lantai ukuran 60 x 60 cm isi 4 keping per dus (1,44 m2), permukaan glossy.',
    'Floor tile 60 x 60 cm, 4 pieces per box (1.44 m2), glossy finish.',
    118000, 129000, 'dus', 300, 4, 'Roman', true, true, 152
  ),
  (
    (select id from public.categories where slug = 'keramik-granit'),
    'KRM-DND-2540',
    'keramik-dinding-25x40-motif',
    'Keramik Dinding 25 x 40 cm Motif',
    'Wall Tile 25 x 40 cm Patterned',
    'Keramik dinding motif marmer untuk kamar mandi dan dapur, isi 10 keping per dus.',
    'Marble-patterned wall tile for bathrooms and kitchens, 10 pieces per box.',
    78000, null, 'dus', 240, 4, 'Roman', true, false, 64
  )
on conflict (slug) do nothing;

-- -----------------------------------------------------------------------------
-- Promo codes (validated inside quote_cart())
-- -----------------------------------------------------------------------------
insert into public.promo_codes (
  code, description_id, description_en,
  discount_type, discount_value, min_transaction, max_discount,
  starts_at, ends_at, usage_limit, per_user_limit,
  scope, product_ids, category_ids, is_active
)
values
  (
    'HEMAT10',
    'Diskon 10% maksimal Rp150.000 untuk belanja minimal Rp1.000.000.',
    '10% off up to IDR 150,000 with a minimum spend of IDR 1,000,000.',
    'percentage', 10, 1000000, 150000,
    now() - interval '1 day', now() + interval '90 days', 100, 1,
    'all', '{}', '{}', true
  ),
  (
    'GRATISONGKIR',
    'Potongan Rp50.000 untuk belanja minimal Rp500.000.',
    'IDR 50,000 off with a minimum spend of IDR 500,000.',
    'fixed', 50000, 500000, null,
    now() - interval '1 day', now() + interval '60 days', null, 2,
    'all', '{}', '{}', true
  ),
  (
    'SEMEN5',
    'Diskon 5% untuk produk kategori Semen & Beton, maksimal Rp200.000.',
    '5% off Cement & Concrete products, capped at IDR 200,000.',
    'percentage', 5, 2000000, 200000,
    now() - interval '1 day', now() + interval '120 days', 50, 1,
    'category', '{}',
    array[(select id from public.categories where slug = 'semen-beton')]::uuid[],
    true
  )
on conflict (code) do nothing;
