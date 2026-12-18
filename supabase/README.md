# Supabase — UD. SINAR DEBORA

Semua akses database dilakukan dari server Next.js memakai **service-role key**
(`src/lib/supabase/server.ts`). Katalog publik juga bisa dibaca dengan anon key
lewat `tryGetCatalogClient()` sehingga policy RLS benar-benar dipakai.

## Struktur

```
supabase/
  migrations/
    0001_init_schema.sql       tabel, enum, index, constraint
    0002_functions.sql         trigger + RPC quote_cart() dan place_order()
    0003_rls.sql               row level security
    0004_shipping_vehicles.sql kendaraan pengiriman + RPC versi vehicle-aware
    0005_delivery_schedule.sql toggle pengiriman, jam pengiriman, snapshot jadwal
    0006_email_auth.sql        kolom email/auth_user_id, phone nullable, login email
    0007_product_storage.sql   bucket Storage publik `products` + policy baca
    0008_product_variants.sql  product_variants + variant_images, harga/stok per warna
    0009_product_merchandising.sql harga modal, satuan harga/stok, batas stok, is_visible
    0010_product_variant_details.sql deskripsi varian, harga coret, minimum pembelian + place_order()
    0011_dynamic_categories.sql nama kategori unik (case-insensitive), gabung duplikat lama
  APPLY_VARIANTS_0008_0011.sql  gabungan verbatim 0008–0011 untuk sekali tempel di SQL Editor
  seed.sql                     data contoh (6 kategori, 13 produk, 3 promo, 2 kendaraan, 4 jam)
```

## Cara menerapkan

### Opsi A — Supabase CLI (disarankan)

```bash
supabase init            # sekali saja: membuat supabase/config.toml
supabase link --project-ref <PROJECT_REF>
supabase db push          # menjalankan seluruh file di migrations/
supabase db reset         # lokal: apply migrations + seed.sql
```

### Opsi B — SQL Editor

Jalankan berurutan di dashboard Supabase: `0001` sampai `0011`, lalu `seed.sql`.
Jika `0001`–`0007` sudah terpasang dan hanya varian yang belum ada, cukup tempel
**sekali** isi `supabase/APPLY_VARIANTS_0008_0011.sql` (gabungan verbatim
`0008`–`0011`) lalu klik **Run**.
Migrasi bersifat **append-only**: jangan mengubah file yang sudah pernah
diterapkan, buat file baru `0012_*.sql`.

### Validasi tanpa Supabase / Docker

`npm run test:db` menerapkan seluruh file SQL (`0001..0011` + seed) ke
PostgreSQL in-memory (PGlite), lalu memeriksa 64 perilaku: trigger keranjang dan
constraint satu keranjang per profil (`carts.profile_id` unik),
profil email-only (email unik, phone nullable, kontak wajib), matematika `quote_cart()`
(diskon, tarif kendaraan, ongkir gratis, batas minimum), snapshot kendaraan dan
jadwal pengiriman di `place_order()` (stok, `sold_count`, pembersihan keranjang,
`promo_redemptions`, validasi jam/toggle pengiriman), pembatalan/kedaluwarsa
pesanan, alamat default tunggal, dan visibilitas RLS untuk role `anon`.

## Model RLS

| Tabel | Policy |
| --- | --- |
| `categories`, `products`, `product_images` | `select` untuk `anon`/`authenticated`, hanya baris `is_active = true` |
| `product_variants`, `variant_images` | `select` publik hanya untuk warna aktif (dan gambar milik warna aktif) |
| `shipping_vehicles` | `select` publik hanya untuk kendaraan dengan `is_active = true` |
| `delivery_settings`, `delivery_time_slots` | RLS aktif tanpa policy → hanya dibaca lewat service role di server |
| `promo_codes` | `select` publik hanya saat aktif dan berada di rentang `starts_at`..`ends_at` |
| `profiles`, `carts`, `cart_items`, `addresses`, `orders`, `order_items`, `promo_redemptions`, `auth_otps`, `auth_sessions` | RLS aktif tanpa policy → **deny-all** untuk anon/authenticated |

Login pop-up memakai nama + email dalam satu form (auto register & auto login).
Email baru otomatis terdaftar sebagai `customer` (nama wajib diisi): server membuat
akun **Supabase Auth** (`auth.users`, `email_confirm: true` sehingga tidak ada
kode/email konfirmasi), menyimpannya di `public.profiles` (`email`, `auth_user_id`,
`phone` nullable), lalu menerbitkan cookie sesi HttpOnly bertanda tangan HMAC
(`src/lib/session.ts`). Email yang sudah ada di `profiles` (customer maupun owner)
langsung login otomatis: tidak ada akun baru yang dibuat dan `full_name` tersimpan
tidak ditimpa oleh nama yang diketik di pop-up (nama boleh kosong untuk email yang
sudah terdaftar). Email unik lewat index `profiles_email_key` pada
`lower(email)` (0006): aplikasi men-trim dan me-lowercase email, mencocokkan
case-insensitive, dan menormalkan baris lama yang masih mixed-case saat login.
`/api/auth/email` dibatasi per IP (30 per 10 menit) dan per email (10 per 10
menit). Akun owner/admin tidak dibuat dari
pop-up: daftarkan manual di `public.profiles` dengan `role = 'owner'`; saat login
pertama, `auth_user_id` ditautkan otomatis. Karena sesi
aplikasi tetap cookie kustom, belum ada policy `auth.uid()`; akses data pembeli
selalu lewat service role di server dan difilter dengan `profile_id` di level
service. Endpoint OTP lama (`auth_otps`) tetap tersedia untuk kompatibilitas.

## RPC (sumber kebenaran harga)

### `quote_cart(p_profile_id, p_promo_code, p_shipping_vehicle_id, p_free_shipping_min)`

Mengembalikan satu baris: `subtotal`, `discount_total`, `shipping_fee`, `total`,
`promo_id`, `promo_code`, `promo_message`, `shipping_vehicle_id`,
`shipping_vehicle_name_id`, `shipping_vehicle_name_en`.

`promo_message` adalah kontrak dengan `src/services/promo.service.ts`:

| Nilai | Arti |
| --- | --- |
| `none` | tanpa kode promo (atau keranjang kosong) |
| `ok` | promo valid, diskon diterapkan |
| `promo_not_found` | kode tidak ada |
| `promo_inactive` | promo dinonaktifkan |
| `promo_not_started` | `now() < starts_at` |
| `promo_expired` | `now() > ends_at` |
| `promo_exhausted` | `used_count >= usage_limit` |
| `promo_user_limit` | pembeli sudah memakai promo sebanyak `per_user_limit` |
| `promo_min_transaction` | subtotal < `min_transaction` |
| `promo_not_applicable` | tidak ada item keranjang yang masuk cakupan promo |

Aturan hitung:

* Diskon dihitung dari subtotal item yang masuk cakupan (`all` / `product` / `category`),
  dibatasi `max_discount` dan tidak pernah melebihi subtotal tersebut.
* Kendaraan dipilih dari `shipping_vehicles` yang `is_active`; bila
  `p_shipping_vehicle_id` null, kendaraan aktif dengan `sort_order` terkecil dipakai.
* Ongkir `0` bila subtotal ≥ `p_free_shipping_min` (default Rp5.000.000), selain itu
  memakai `shipping_vehicles.fee` kendaraan terpilih.
* `total = subtotal - discount_total + shipping_fee`.

### `place_order(p_profile_id, p_address_id, p_promo_code, p_notes, p_shipping_vehicle_id, p_free_shipping_min, p_delivery_date, p_delivery_time)`

Checkout atomik dalam satu transaksi:

1. Validasi keranjang tidak kosong, alamat milik pembeli, dan kendaraan aktif
   (`shipping_vehicle_unavailable` bila tidak ada).
2. Tolak produk nonaktif/terhapus (`product_unavailable`) dan stok kurang
   (`insufficient_stock`).
3. Validasi pengiriman: toggle `delivery_settings.is_enabled` harus aktif
   (`delivery_disabled`), slot wajib diisi (`delivery_time_required`), jam harus
   ada & aktif di `delivery_time_slots`, tanggal harus hari ini/besok menurut
   zona waktu `Asia/Jakarta`, dan jam hari ini yang sudah lewat ditolak
   (`delivery_time_unavailable`).
4. Hitung ulang harga lewat `quote_cart()` — klien tidak pernah mengirim nominal.
5. Simpan snapshot alamat ke `orders.shipping_address`, snapshot nama kendaraan ke
   `orders.shipping_vehicle_*`, snapshot jadwal ke `orders.delivery_date` /
   `orders.delivery_time`, dan harga satuan ke `order_items`.
6. Kurangi `products.stock`, tambah `products.sold_count`.
7. Catat `promo_redemptions` dan naikkan `promo_codes.used_count`.
8. Kosongkan `cart_items`.

Pesan `raise exception` dipetakan ke `AppError` oleh `mapOrderError()` di
`src/services/order.service.ts` (`empty_cart`, `address_not_found`,
`product_unavailable`, `insufficient_stock`, `promo_*`, `delivery_*`).

## Trigger

| Trigger | Fungsi |
| --- | --- |
| `profiles_create_cart` | setiap profil baru langsung mendapat satu baris `carts` (dijaga unik oleh `carts_profile_id_key`) |
| `addresses_single_default` | hanya boleh ada satu alamat `is_default` per pembeli |
| `orders_restore_stock` | saat `status` menjadi `cancelled`/`expired`, stok dikembalikan dan `sold_count` dikoreksi (dijaga agar tidak dobel) |
| `*_set_updated_at` | menjaga `updated_at` di semua tabel utama |
| `next_order_number()` | nomor order `BJ-YYYYMMDD-NNNN` dari sequence `order_number_seq` |

## Gambar produk

`next.config.mjs` hanya mengizinkan host `**.supabase.co` / `**.supabase.in`.
Seed Supabase (`supabase/seed.sql`) sengaja tidak mengisi `product_images` agar UI
memakai placeholder sampai foto asli diunggah. Mode demo tidak memakai bucket;
seed in-memory sudah membawa beberapa foto SVG dummy untuk produk unggulan
(`src/lib/demo/dummy-images.ts`). Panel owner (`/admin/products`) mengunggah foto
ke bucket Storage publik bernama `products` lewat
`POST /api/admin/products/images` (maks. 3 foto/produk dan 3 foto/varian, 4 MB/foto,
JPG/PNG/WEBP/AVIF). Migrasi `0007_product_storage.sql` membuat bucket tersebut
sekaligus policy `select` publik untuk bucket `products` (aman/no-op di PGlite).
Bila perlu membuat ulang manual lewat Dashboard → Storage / SQL:

```sql
insert into storage.buckets (id, name, public)
values ('products', 'products', true)
on conflict (id) do update set public = true;

drop policy if exists "products_public_read" on storage.objects;
create policy "products_public_read" on storage.objects
  for select to public using (bucket_id = 'products');
```

Setelah bucket ada, foto dapat ditambahkan dari panel owner atau manual:

```sql
insert into public.product_images (product_id, url, alt, sort_order, is_primary)
values (
  (select id from public.products where slug = 'semen-portland-tiga-roda-50-kg'),
  'https://<project-ref>.supabase.co/storage/v1/object/public/products/semen-tiga-roda.jpg',
  'Semen Portland Tiga Roda 50 kg',
  0,
  true
);
```

Hanya satu gambar `is_primary` per produk (dijaga unique partial index).

## Varian warna (0008)

`product_variants` menyimpan pilihan warna per produk: `name_id`/`name_en`,
`color_hex`, `sku` unik, `price` (null = ikut `products.price`), `stock` per
warna, `is_active`, dan `sort_order`. `variant_images` menyimpan galeri foto tiap
warna (satu `is_primary` per warna) dan disimpan di bucket `products` yang sama
(`POST /api/admin/products/variants/images`). `cart_items.variant_id` dan
`order_items.variant_id`/`variant_name`/`variant_sku` dibuat nullable sehingga
produk tanpa warna tetap berjalan. `quote_cart()` dan `place_order()` memakai
`coalesce(variant.price, product.price)`, memvalidasi stok produk **dan** stok
warna, serta mengembalikan stok ke pool warna saat pesanan dibatalkan.
Satu produk bisa muncul sekali per warna di keranjang (partial unique index).

## Kolom merchandising produk (0009)

`0009_product_merchandising.sql` menambah kolom di `products`:

| Kolom | Arti |
| --- | --- |
| `cost_price` | harga modal (opsional, hanya untuk admin) |
| `price_unit`, `stock_unit` | label satuan harga/stok (null = ikut `unit`) |
| `low_stock_threshold` | batas peringatan stok di panel admin (default 10) |
| `material_type` | jenis material (semen, pasir, keramik, ...), dipakai pencarian admin |
| `is_visible` | `false` menyembunyikan produk aktif dari website publik |

Storefront memfilter `is_active = true` **dan** `is_visible = true`; panel owner
tetap melihat semua produk. Sebelum 0008/0009 diterapkan, service mendeteksi
skema lewat `supportsProductVariants()` / `supportsProductMerchandising()`
(`src/lib/schema-support.ts`) dan memakai query versi lama agar katalog serta
panel admin tetap berjalan.

## Detail varian produk (0010)

`0010_product_variant_details.sql` melengkapi data tiap varian:

| Kolom | Arti |
| --- | --- |
| `description` | deskripsi khusus varian (opsional, maks. 2000 karakter) |
| `compare_price` | harga coret varian (tampilan saja; keranjang tetap memakai `coalesce(price, products.price)`) |
| `min_order` | minimum pembelian per varian (default 1) |

`place_order()` didefinisikan ulang dengan signature yang sama sehingga cek
minimum pembelian mengikuti varian terpilih
(`coalesce(v.min_order, p.min_order)`), dan `restore_order_stock()` tetap
mengembalikan stok ke pool varian. Service admin menyinkronkan baris produk
induk (`stock` = total stok varian, `price` = harga varian termurah,
`min_order` = minimum terkecil, `compare_at_price` dari varian termurah) setiap
kali varian dibuat, diubah, atau dihapus, sehingga pool stok produk di
`place_order()` selalu cukup untuk semua varian. Tanpa 0010, service memakai
`supportsVariantDetails()` dan melewati kolom baru tanpa error.

## Kategori dinamis (0011)

Owner dapat membuat kategori langsung dari form Tambah Produk
(`POST /api/admin/categories`). `0011_dynamic_categories.sql`:

* menggabungkan kategori lama yang namanya sama tanpa membedakan huruf
  besar/kecil/spasi tepi (produk yang menunjuk duplikat dipindahkan ke baris
  yang dipertahankan, lalu baris duplikat dihapus);
* membuat unique index `categories_name_ci_key` pada
  `lower(btrim(name_id))` sehingga dua request bersamaan tidak bisa menyimpan
  kategori yang sama dua kali.

Slug tetap unik lewat `categories_slug_key`; service admin menambahkan akhiran
`-2`, `-3`, ... bila slug sudah terpakai. `products.category_id` sudah
mereferensikan `categories(id) on delete restrict` sejak 0001, sehingga kategori
yang masih dipakai produk tidak bisa dihapus. Tanpa 0011, service tetap
memeriksa duplikat di aplikasi (kategori yang sudah ada dikembalikan apa
adanya), hanya jaminan balapan (race) tingkat database yang belum aktif.

## Catatan operasional

* `auth_otps` menyimpan hash HMAC kode OTP, bukan kode aslinya; rate limit dihitung
  dari tabel ini sehingga tetap berlaku setelah cold start.
* `profiles.email` unik (case-insensitive) dan `profiles.phone` boleh `null` untuk
  akun email; constraint `profiles_contact_check` mewajibkan minimal salah satu.
* Akun baru dari pop-up selalu `role = 'customer'`. Owner/admin dibuat manual:
  `insert into public.profiles (full_name, email, role) values ('Nama', 'email@toko.id', 'owner');`
  atau, bila email sudah terdaftar sebagai customer,
  `update public.profiles set role = 'owner' where lower(email) = lower('email@toko.id');`
* Akun Supabase Auth dibuat lewat Admin API dengan `email_confirm: true`; tidak ada
  email/OTP yang dikirim. `auth_user_id` menautkan profil ke `auth.users.id`.
* `auth_sessions.expires_at` diperpanjang (sliding) lewat `touchSession()`.
* Order `pending_payment` dibuat dengan `expires_at = now() + 24 jam`; job pembersihan
  bisa memakai index parsial `orders_pending_expiry_idx`.
* Jangan pernah mengekspos `SUPABASE_SERVICE_ROLE_KEY` ke browser.
