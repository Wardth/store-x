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
  seed.sql                     data contoh (6 kategori, 13 produk, 3 promo, 2 kendaraan)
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

Jalankan berurutan di dashboard Supabase: `0001`, `0002`, `0003`, `0004`, lalu
`seed.sql`. Migrasi bersifat **append-only**: jangan mengubah file yang sudah
pernah diterapkan, buat file baru `0005_*.sql`.

### Validasi tanpa Supabase / Docker

`npm run test:db` menerapkan kelima file SQL ke PostgreSQL in-memory (PGlite),
lalu memeriksa 27 perilaku: trigger keranjang, matematika `quote_cart()`
(diskon, tarif kendaraan, ongkir gratis, batas minimum), snapshot kendaraan di
`place_order()` (stok, `sold_count`, pembersihan keranjang,
`promo_redemptions`), pembatalan/kedaluwarsa pesanan, alamat default tunggal,
dan visibilitas RLS untuk role `anon`.

## Model RLS

| Tabel | Policy |
| --- | --- |
| `categories`, `products`, `product_images` | `select` untuk `anon`/`authenticated`, hanya baris `is_active = true` |
| `shipping_vehicles` | `select` publik hanya untuk kendaraan dengan `is_active = true` |
| `promo_codes` | `select` publik hanya saat aktif dan berada di rentang `starts_at`..`ends_at` |
| `profiles`, `carts`, `cart_items`, `addresses`, `orders`, `order_items`, `promo_redemptions`, `auth_otps`, `auth_sessions` | RLS aktif tanpa policy → **deny-all** untuk anon/authenticated |

Autentikasi pembeli memakai OTP + cookie HttpOnly bertanda tangan HMAC
(`src/lib/session.ts`), bukan Supabase Auth. Karena itu tidak ada policy
`auth.uid()`; akses data pembeli selalu lewat service role di server dan
difilter dengan `profile_id` di level service. Jika nanti pindah ke Supabase
Auth, tambahkan policy owner-scoped di `0004_*.sql`.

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

### `place_order(p_profile_id, p_address_id, p_promo_code, p_notes, p_shipping_vehicle_id, p_free_shipping_min)`

Checkout atomik dalam satu transaksi:

1. Validasi keranjang tidak kosong, alamat milik pembeli, dan kendaraan aktif
   (`shipping_vehicle_unavailable` bila tidak ada).
2. Tolak produk nonaktif/terhapus (`product_unavailable`) dan stok kurang
   (`insufficient_stock`).
3. Hitung ulang harga lewat `quote_cart()` — klien tidak pernah mengirim nominal.
4. Simpan snapshot alamat ke `orders.shipping_address`, snapshot nama kendaraan ke
   `orders.shipping_vehicle_*`, dan harga satuan ke `order_items`.
5. Kurangi `products.stock`, tambah `products.sold_count`.
6. Catat `promo_redemptions` dan naikkan `promo_codes.used_count`.
7. Kosongkan `cart_items`.

Pesan `raise exception` dipetakan ke `AppError` oleh `mapOrderError()` di
`src/services/order.service.ts` (`empty_cart`, `address_not_found`,
`product_unavailable`, `insufficient_stock`, `promo_*`).

## Trigger

| Trigger | Fungsi |
| --- | --- |
| `profiles_create_cart` | setiap profil baru langsung mendapat satu baris `carts` |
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
`POST /api/admin/products/images` (maks. 8 foto/produk, 4 MB/foto,
JPG/PNG/WEBP/AVIF). Buat bucket sekali (atau lewat Dashboard → Storage):

```sql
insert into storage.buckets (id, name, public)
values ('products', 'products', true)
on conflict (id) do update set public = true;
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

## Catatan operasional

* `auth_otps` menyimpan hash HMAC kode OTP, bukan kode aslinya; rate limit dihitung
  dari tabel ini sehingga tetap berlaku setelah cold start.
* `auth_sessions.expires_at` diperpanjang (sliding) lewat `touchSession()`.
* Order `pending_payment` dibuat dengan `expires_at = now() + 24 jam`; job pembersihan
  bisa memakai index parsial `orders_pending_expiry_idx`.
* Jangan pernah mengekspos `SUPABASE_SERVICE_ROLE_KEY` ke browser.
