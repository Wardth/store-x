# UD. SINAR DEBORA

**Dev by Thong**

Toko bangunan online (building materials e-commerce) untuk pasar Indonesia:
katalog produk, keranjang, checkout dengan promo, pembayaran Midtrans Snap,
dan riwayat pesanan — dua bahasa (Bahasa Indonesia / English) dengan harga Rupiah.

Dibangun dengan **Next.js 14 App Router**, **TypeScript strict**, **Tailwind CSS**,
**Supabase** (Postgres + Storage + Auth) dan **Midtrans Snap**. Pop-up login memakai
nama + email dalam satu form (**auto register & auto login**): email baru otomatis
terdaftar sebagai customer dengan akun Supabase Auth yang sudah terkonfirmasi (tanpa
kode konfirmasi), sedangkan email yang sudah terdaftar langsung masuk memakai profil
lama (nama tersimpan tidak ditimpa). Akun owner/admin didaftarkan manual di database.
Sesi pembeli memakai cookie HttpOnly bertanda HMAC.

## Identitas toko

Nama toko, alamat, nomor telepon/WhatsApp, email, jam operasional, dan rekening
bank diatur terpusat di [`src/config/store-config.ts`](src/config/store-config.ts).
Ubah nilai di file tersebut dan seluruh tampilan (navbar, footer, metadata, pesan
OTP, instruksi pembayaran) otomatis mengikuti.

## Menjalankan secara lokal

```bash
npm install
cp .env.example .env.local     # isi kredensial Supabase + AUTH_SECRET
npm run dev                    # http://localhost:3000
```

Siapkan database lebih dulu (lihat [`supabase/README.md`](supabase/README.md)):

```bash
supabase link --project-ref <PROJECT_REF>
supabase db push       # migrations 0001..0011
psql "$DATABASE_URL" -f supabase/seed.sql   # data contoh (opsional)
```

## Mode demo (tanpa backend)

`DEMO_MODE=true` menjalankan seluruh toko dari data in-memory di server — tanpa
project Supabase, tanpa kredensial Midtrans, tanpa `AUTH_SECRET`. Berguna untuk
demo produk, review desain, atau QA alur pembeli.

```bash
# .env.local
DEMO_MODE=true
npm run dev                    # http://localhost:3000
```

Yang berlaku saat mode demo aktif:

- katalog, promo, keranjang, alamat, checkout, dan pesanan memakai seed
  `src/lib/demo/seed-data.ts`; state disimpan di `globalThis`, jadi hilang saat
  server restart (`src/lib/demo/store.ts`);
- empat produk unggulan sudah membawa 3 foto demo (SVG data URL) dari
  `src/lib/demo/dummy-images.ts`, sedangkan produk lain tetap memakai placeholder
  agar alur unggah foto owner tetap bisa diuji dari kondisi kosong;
- login cukup dengan nama + email (email dinormalisasi lowercase) tanpa kode
  konfirmasi; email baru otomatis terdaftar sebagai customer dan email yang sudah
  terdaftar langsung masuk (auto login) memakai nama yang tersimpan. Endpoint OTP
  lama (`/api/auth/otp/*`) tetap ada memakai kode demo `123456` bila perlu;
- checkout meminta pembeli memilih kendaraan pengiriman (contoh: **Mobil Kecil**
  Rp50.000 atau **Mobil Besar** Rp150.000) dan jam pengiriman yang tersedia; tarif,
  status aktif, dan jam harian diatur dari `/admin/shipping`, jam yang sudah lewat
  otomatis disembunyikan, dan pilihan tersebut ikut tersimpan di snapshot pesanan;
- sebelum membuat pesanan/pembayaran pembeli melihat pop up konfirmasi berisi nama
  penerima, nomor HP, alamat, jadwal pengiriman, serta rincian harga; halaman
  pembayaran dan detail pesanan menyediakan tombol **Unduh PDF** (multi-bahasa);
- checkout tetap membuat pesanan `pending_payment`, dan halaman pembayaran
  menampilkan instruksi transfer manual karena Midtrans tidak dipanggil. Di mode
  demo, tombol **Periksa status** disimulasikan: klik pertama tetap pending,
  klik kedua menandai pesanan lunas;
- pesanan yang sudah lunas dapat dilihat pemilik di `/admin/orders`;
- pembatalan pesanan mengembalikan stok di state demo;
- `getServerEnv()` tidak mewajibkan variabel Supabase maupun `AUTH_SECRET`;
- akun owner untuk panel `/admin` didaftarkan manual di database pada produksi; di
  mode demo, email pada `ADMIN_EMAILS` berfungsi sebagai owner demo (tanpa akun
  pertama otomatis). Nomor HP lama tetap didukung lewat `ADMIN_PHONES` (fallback
  mode demo: `081200000001`).

Mode demo tidak pernah aktif otomatis di produksi. Bila kredensial backend
kosong dan `DEMO_MODE` tidak di-set, halaman katalog tetap tampil dengan empty
state, sedangkan alur yang butuh backend (login email, keranjang, checkout,
pesanan) gagal dengan log eksplisit dari `src/lib/env.ts` — tidak ada data palsu
yang disajikan. Deployment produksi yang memang ingin demo harus menulis
`DEMO_MODE=true` secara eksplisit.

## Variabel environment

| Variabel | Wajib | Keterangan |
| --- | --- | --- |
| `DEMO_MODE` | tidak | `true` = jalan penuh dari data in-memory, tanpa Supabase/Midtrans (lihat bagian di atas) |
| `NEXT_PUBLIC_SUPABASE_URL` | ya* | URL project Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ya* | dipakai untuk pembacaan katalog publik (RLS aktif) |
| `SUPABASE_SERVICE_ROLE_KEY` | ya* | **server-only**, melewati RLS |
| `AUTH_SECRET` | ya* | ≥32 karakter, untuk HMAC token sesi & OTP lama |
| `AUTH_SESSION_TTL_MINUTES` | tidak | default `90`, diperpanjang selama tab aktif |
| `AUTH_OTP_DEV_MODE` | tidak | `true` hanya di development: kode OTP dikembalikan API dan form login langsung masuk tanpa layar OTP |
| `AUTH_OTP_SMS_WEBHOOK_URL` | tidak | webhook pengiriman SMS `{ phone, code }` |
| `NEXT_PUBLIC_SITE_URL` | tidak | default `http://localhost:3000`, dipakai untuk redirect Midtrans |
| `MIDTRANS_SERVER_KEY` | tidak | bila kosong, halaman pembayaran memakai instruksi transfer manual |
| `NEXT_PUBLIC_MIDTRANS_CLIENT_KEY` | tidak | dipakai Snap.js di browser |
| `MIDTRANS_IS_PRODUCTION` | tidak | `false` = sandbox |
| `ADMIN_PHONES` | tidak | daftar nomor HP pemilik untuk login OTP lama (pisah koma/spasi, `08xx`/`628xx`); di mode demo kosong = `081200000001` |
| `ADMIN_EMAILS` | tidak | khusus `DEMO_MODE`: daftar email owner demo (pisah koma); di produksi owner didaftarkan manual di `public.profiles` dengan `role = 'owner'` |

\* Wajib kecuali `DEMO_MODE=true`. Tanpa `AUTH_SECRET` (dan tanpa mode demo)
aplikasi menolak melayani alur login dengan pesan yang jelas (`src/lib/env.ts`
memvalidasi dengan zod). Tanpa kredensial Supabase, halaman katalog tampil dengan
empty state (`tryGetSupabaseAdmin()` / `tryGetCatalogClient()`), sementara login,
keranjang, checkout, dan pesanan gagal dengan log `Missing or invalid server
environment variables: ...` — tidak pernah diam-diam menyajikan data palsu.

## Script npm

| Script | Fungsi |
| --- | --- |
| `npm run dev` | development server |
| `npm run build` / `npm start` | build produksi / jalankan hasil build |
| `npm run lint` | ESLint (`next lint`, direktori `src`) |
| `npm run type-check` | `tsc --noEmit` |
| `npm run check:i18n` | bandingkan key `t('...')` dengan `src/locales/*.json` |
| `npm run check:client-boundary` | laporkan file non-`'use client'` yang mengimpor modul client-only |
| `npm run test:db` | jalankan migrasi + seed ke Postgres in-memory (PGlite) dan uji `quote_cart`/`place_order`/stok/RLS |
| `npm run check` | lint + type-check + kedua guard di atas |

## Arsitektur singkat

```
src/app/            halaman App Router (semua halaman data = server component + force-dynamic)
src/app/api/        route handler: auth, cart, checkout, orders, payments, promo, addresses, profile
src/services/       lapisan data (catalog, cart, order, promo, payment, profile, auth, address)
src/lib/            env, session, supabase client, midtrans, security, validation, errors, rows
src/components/     ui (button, dialog, input, pagination, feedback), layout, product, cart, order
src/i18n/           resources.ts (server-safe) + config.ts (client) + server.ts (RSC helper)
src/locales/        id-ID.json, en-US.json
supabase/           migrations + seed + dokumentasi database
```

Prinsip yang dijaga:

1. **Harga tidak pernah dipercaya dari klien.** Diskon, ongkir, dan total dihitung
   di Postgres (`quote_cart`) dan dipakai ulang saat checkout (`place_order`).
2. **Mutasi hanya lewat API route.** Klien memakai `apiFetch` →
   `resolveApiError(error, t)` → `toast` → `router.refresh()`.
3. **Halaman butuh login tidak me-redirect.** Ditampilkan `<LoginRequired/>`
   inline agar pengguna bisa login lewat dialog tanpa kehilangan konteks.
4. **Batas server/client tegas.** `src/i18n/resources.ts` bebas `react-i18next`
   supaya bisa diimpor server component; guard `check:client-boundary` menjaga ini.
5. **Stok dan promo konsisten.** Stok dikunci di dalam transaksi checkout, dan
   trigger mengembalikannya saat pesanan dibatalkan.

## Panel pemilik (owner)

Akun owner/admin tidak dibuat lewat pop-up pendaftaran. Daftarkan manual di
`public.profiles` dengan `role = 'owner'`, misalnya lewat Supabase SQL Editor:

```sql
insert into public.profiles (full_name, email, role)
values ('Nama Pemilik', 'pemilik@toko.id', 'owner');
```

Jika email owner sudah terlanjur terdaftar sebagai customer dari pop-up, ubah
role-nya:

```sql
update public.profiles set role = 'owner' where lower(email) = lower('pemilik@toko.id');
```

Saat owner masuk lewat pop-up memakai email tersebut, server menautkan akun
Supabase Auth (`auth_user_id`) secara otomatis. Email baru dari pop-up selalu
terdaftar sebagai `customer`; email yang sudah ada di `profiles` (customer maupun
owner) langsung login otomatis tanpa membuat akun baru dan tanpa menimpa nama
tersimpan. Nomor HP pada `ADMIN_PHONES` tetap berlaku untuk alur OTP
lama. Pemilik melihat tautan **Kelola Toko** di navbar (dan di menu akun) menuju `/admin`:

- `/admin/products` — cari produk, ubah harga, harga coret, stok, minimal order,
  status tayang, serta kelola foto produk (unggah hingga 3 foto, pilih foto utama,
  dan hapus). Baris dengan stok ≤ 10 ditandai.
- `/admin/promos` — buat dan ubah voucher toko: kode, deskripsi, diskon persentase
  atau nominal, minimum transaksi, maksimum diskon, periode, kuota total, batas per
  pengguna, serta aktif/nonaktif.

Semua mutasi lewat route owner-only (`/api/admin/products`,
`/api/admin/products/images`, `/api/admin/promos`) yang memeriksa sesi `owner` dan
origin request. Foto produk diunggah ke bucket Storage publik bernama `products`
(maksimal 3 foto per produk dan 3 foto per varian, 4 MB per foto; JPG/PNG/WEBP/AVIF); migrasi
`0007_product_storage.sql` membuat bucket tersebut beserta policy baca publiknya.
Baris `product_images` menyimpan URL foto yang terhubung ke produk. Di mode demo
foto disimpan sebagai data URL in-memory sehingga tidak memerlukan Supabase; seed
demo juga memuat beberapa foto SVG bawaan untuk produk unggulan.

Tombol **+ Tambah Produk** di `/admin/products` membuka form produk utama
(nama, merek, kategori, jenis material opsional, SKU otomatis/editable,
deskripsi, dan maksimal 3 gambar utama dengan pratinjau), lalu tombol
**+ Tambah Varian** tepat di bawah upload gambar utama menampilkan form varian
di bawahnya: nama varian, SKU otomatis/manual, maksimal 3 gambar varian, harga
jual, harga coret, stok, minimum pembelian, status aktif, dan deskripsi. Varian
bisa diubah, dihapus, diurutkan, dan formnya dibuka/ditutup; produk utama tetap
menjadi induk semua varian. Harga/stok produk utama hanya dipakai bila produk
tidak memiliki varian; jika ada varian, nilai induk mengikuti varian
(harga termurah, total stok, minimum terkecil). Tombol **Simpan Produk**
mengirim produk, seluruh varian, dan semua foto dalam satu request multipart
(`POST /api/admin/products`); server menyimpan semuanya sebagai satu bundle dan
menghapus kembali produk beserta file yang sudah diunggah bila salah satu
langkah gagal, sehingga tidak ada produk yang tersimpan sebagian.

Kategori tidak lagi statis di frontend: dropdown kategori pada form produk
bersifat searchable, menampilkan semua kategori dari tabel `categories`, dan
bila nama yang diketik belum ada muncul pilihan **+ Tambah kategori "<nama>"**
yang langsung menyimpan kategori baru lewat `POST /api/admin/categories`,
memilihnya otomatis, dan memunculkannya di filter Kelola Produk serta filter
katalog toko tanpa refresh. Nama kategori dinormalkan (spasi berlebih
dihilangkan), unik tanpa membedakan huruf besar/kecil (unique index
`categories_name_ci_key`, migrasi `0011_dynamic_categories.sql`), dan slug
dibuat otomatis serta unik; jika dua admin menambah nama yang sama bersamaan,
backend mengembalikan kategori yang sudah ada.

Di halaman detail produk pelanggan, identitas toko **SINAR DEBORA** selalu
tampil di atas nama produk. Halaman dibuka dengan menampilkan produk utama
lebih dulu (foto utama, nama, harga, stok, dan SKU produk); foto tiap varian
aktif ditambahkan setelah foto utama di galeri sehingga menggeser atau
mengklik thumbnail foto varian langsung memilih varian tersebut dan mengganti
nama, harga, harga coret, stok, minimum pembelian, serta SKU (menggeser kembali
ke foto utama mengembalikan tampilan produk utama). Panel **Pilih Varian**
(termasuk pilihan **Utama**) hanya muncul bila ada varian yang belum punya
foto. Kartu katalog produk bervarian tidak menampilkan tombol **Pilih varian**;
seluruh kartu tetap bisa diklik menuju halaman detail. Gambar
utama bisa diklik untuk zoom. Keranjang menyimpan `variant_id`, nama varian,
SKU, gambar varian, harga, dan jumlah per baris; varian berbeda menjadi baris
terpisah, sedangkan produk+varian yang sama menambah jumlah.
Migrasi `0008_product_variants.sql`, `0009_product_merchandising.sql`,
`0010_product_variant_details.sql`, dan `0011_dynamic_categories.sql` menyimpan
semua data ini (varian kini juga
punya nama sendiri, deskripsi, harga coret, dan minimum pembelian); tanpa
migrasi tersebut katalog tetap jalan dengan jalur lama. Tombol **+ Tambah
Varian** di form Tambah Produk maupun halaman edit **selalu tampil** walau
database belum dimigrasi; selama belum dimigrasi, panel owner menampilkan
peringatan dan penyimpanan varian ditolak dengan pesan yang menyuruh
menjalankan `supabase/APPLY_VARIANTS_0008_0011.sql` (gabungan `0008`–`0011`,
sekali tempel di Supabase SQL Editor).

Di panel owner, halaman **Kelola Produk** menampilkan kartu produk (gambar,
nama, merek, harga, harga coret, stok, label diskon) dengan pencarian nama/SKU
dan filter kategori. Menambah produk mendukung produk utama (maks. 3 gambar)
plus varian sebanyak yang diperlukan; mengklik kartu membuka halaman pengaturan
`/admin/products/<id>` dengan tab Produk Utama + tiap varian, navigasi panah
antarvarian, serta pengaturan gambar, harga, stok, minimum pembelian, dan status
per varian.

Login email tidak mengirim kode konfirmasi/OTP (akun Supabase Auth dibuat dengan
`email_confirm: true`). Satu form menangani dua kondisi: email belum terdaftar →
auto register sebagai customer (nama wajib diisi); email sudah terdaftar → auto
login memakai profil tersimpan (nama yang tersimpan tidak ditimpa, nama di pop-up
diabaikan dan boleh kosong). Email adalah identitas unik: di-trim, di-lowercase, dan
dicocokkan case-insensitive terhadap unique index `lower(email)` di
`public.profiles`; baris lama yang masih mixed-case dinormalkan saat login. Endpoint
`/api/auth/email` dibatasi per IP dan per email. Session token dibuat di server,
disimpan hanya sebagai hash HMAC, dan dikirim sebagai cookie HttpOnly `SameSite=Lax`
sehingga tetap aktif setelah refresh. Karena tidak ada verifikasi kepemilikan email,
siapa pun yang mengetahui email owner dapat masuk sebagai owner. Untuk produksi
publik, aktifkan verifikasi (OTP/magic link/password) sebelum menyimpan data
sensitif.

Halaman detail produk menampilkan galeri: tombol panah, thumbnail, navigasi keyboard,
dan geser (swipe) di layar sentuh. Foto dengan tanda **Utama** dipakai sebagai cover
kartu produk di beranda dan katalog.

## Alur pembeli

`/` → `/products` → `/products/[slug]` → `/cart` → `/checkout` (pilih alamat,
kendaraan pengiriman, jam pengiriman, lalu konfirmasi pop up) → `/payment/[id]`
(Snap atau transfer manual, dengan unduh PDF) → `/orders` → `/orders/[number]`
(termasuk pembatalan selama status masih `pending_payment` dan unduh PDF).

Pemilik toko memakai `/admin/products`, `/admin/orders`, `/admin/shipping`, dan
`/admin/promos`. Tab **Pengiriman** mengatur toggle pengiriman aktif/nonaktif,
jam pengiriman harian (tambah/ubah/hapus/aktifkan), nama, tarif, urutan, dan status
aktif kendaraan; tab **Pesanan** menampilkan semua pesanan pembeli beserta
kendaraan, jadwal pengiriman, alamat, dan status pembayarannya.

## Midtrans (sandbox)

1. Ambil **Server Key** dan **Client Key** dari dashboard sandbox Midtrans.
2. Isi `MIDTRANS_SERVER_KEY`, `NEXT_PUBLIC_MIDTRANS_CLIENT_KEY`,
   `MIDTRANS_IS_PRODUCTION=false`.
3. Daftarkan URL notifikasi: `https://<domain>/api/payments/midtrans/webhook`
   (HTTP method `POST`, tanpa auth header — signature diverifikasi dengan SHA-512
   `order_id + status_code + gross_amount + serverKey`).
4. Uji kartu sandbox `4811 1111 1111 1114`, dan pastikan nominal notifikasi harus
   sama dengan `orders.total` — selisih sekecil apa pun ditolak.
5. Notifikasi duplikat aman: pesanan yang sudah `paid` tidak diturunkan statusnya.
6. Pemetaan status: `capture`/`settlement` → `paid` (kecuali `fraud_status = deny`
   → `cancelled` dan `challenge` → tetap `pending_payment`), `pending`/`authorize`
   → `pending_payment`, `deny`/`cancel` → `cancelled`, `expire` → `expired`,
   `failure` → `pending_payment` + `failed`, `refund`/`partial_refund` →
   `cancelled` + `refunded`. Pesanan `cancelled`/`expired` sudah mengembalikan stok,
   jadi notifikasi `pending`/`expire` yang terlambat diabaikan; settlement terlambat
   tetap diterima dan dicatat di log.
7. Checkout menunggu Snap maksimal 2 detik. Kalau Midtrans lebih lambat, pesanan
   tetap tersimpan dan halaman `/payment/[id]` menampilkan tombol **Bayar sekarang**
   yang membuat transaksi Snap saat itu juga lewat `POST /api/orders/[number]/pay`.

Tanpa kredensial Midtrans, checkout tetap membuat pesanan berstatus
`pending_payment` dan halaman pembayaran menampilkan instruksi transfer bank dari
`storeConfig.bankAccounts`.

## Checklist sebelum deploy

- [ ] `npm run check` dan `npm run test:db` bersih (lint, tsc, i18n, client boundary, SQL)
- [ ] `npm run build` sukses
- [ ] `DEMO_MODE` kosong/`false` (mode demo hanya untuk showcase, bukan produksi toko asli)
- [ ] Migrasi `0001..0011` + seed sudah diterapkan ke project Supabase produksi
- [ ] `AUTH_OTP_DEV_MODE=false`, `AUTH_SECRET` acak ≥32 karakter
- [ ] Akun owner sudah didaftarkan manual di `public.profiles` (`role = 'owner'`)
- [ ] `MIDTRANS_IS_PRODUCTION=true` dan URL notifikasi terdaftar
- [ ] RLS aktif pada semua tabel (lihat `supabase/migrations/0003_rls.sql`)
- [ ] Bucket Storage `products` dibuat (migrasi `0007`) dan host-nya diizinkan di `next.config.mjs`
