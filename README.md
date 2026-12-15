# UD. SINAR DEBORA

Toko bangunan online (building materials e-commerce) untuk pasar Indonesia:
katalog produk, keranjang, checkout dengan promo, pembayaran Midtrans Snap,
dan riwayat pesanan — dua bahasa (Bahasa Indonesia / English) dengan harga Rupiah.

Dibangun dengan **Next.js 14 App Router**, **TypeScript strict**, **Tailwind CSS**,
**Supabase** (Postgres + Storage) dan **Midtrans Snap**. Tanpa Supabase Auth:
login pembeli memakai OTP SMS + cookie sesi HttpOnly bertanda HMAC.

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
supabase db push       # migrations 0001..0003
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
- login cukup dengan nama + nomor HP berformat `08xxxxxxxxxx` (tanpa `+62`);
  karena tidak ada gateway SMS, kode OTP yang dikembalikan API langsung
  diverifikasi otomatis sehingga pembeli tidak melihat layar input OTP; profil
  dan keranjang dibuat otomatis pada verifikasi pertama;
- checkout meminta pembeli memilih kendaraan pengiriman (contoh: **Mobil Kecil**
  Rp50.000 atau **Mobil Besar** Rp150.000); tarif dan status aktifnya diatur dari
  `/admin/shipping`, dan pilihan tersebut ikut tersimpan di snapshot pesanan;
- checkout tetap membuat pesanan `pending_payment`, dan halaman pembayaran
  menampilkan instruksi transfer manual karena Midtrans tidak dipanggil. Di mode
  demo, tombol **Periksa status** disimulasikan: klik pertama tetap pending,
  klik kedua menandai pesanan lunas;
- pesanan yang sudah lunas dapat dilihat pemilik di `/admin/orders`;
- pembatalan pesanan mengembalikan stok di state demo;
- `getServerEnv()` tidak mewajibkan variabel Supabase maupun `AUTH_SECRET`;
- nomor HP pemilik untuk panel `/admin` memakai `ADMIN_PHONES`; bila kosong, mode
  demo memakai `081200000001` (kode OTP tetap `123456`).

Mode demo tidak pernah aktif otomatis di produksi. Bila kredensial backend
kosong dan `DEMO_MODE` tidak di-set, halaman katalog tetap tampil dengan empty
state, sedangkan alur yang butuh backend (login OTP, keranjang, checkout,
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
| `AUTH_SECRET` | ya* | ≥32 karakter, untuk HMAC hash OTP & token sesi |
| `AUTH_SESSION_TTL_MINUTES` | tidak | default `90`, diperpanjang selama tab aktif |
| `AUTH_OTP_DEV_MODE` | tidak | `true` hanya di development: kode OTP dikembalikan API dan form login langsung masuk tanpa layar OTP |
| `AUTH_OTP_SMS_WEBHOOK_URL` | tidak | webhook pengiriman SMS `{ phone, code }` |
| `NEXT_PUBLIC_SITE_URL` | tidak | default `http://localhost:3000`, dipakai untuk redirect Midtrans |
| `MIDTRANS_SERVER_KEY` | tidak | bila kosong, halaman pembayaran memakai instruksi transfer manual |
| `NEXT_PUBLIC_MIDTRANS_CLIENT_KEY` | tidak | dipakai Snap.js di browser |
| `MIDTRANS_IS_PRODUCTION` | tidak | `false` = sandbox |
| `ADMIN_PHONES` | tidak | daftar nomor HP pemilik (pisah koma/spasi, `08xx`/`628xx`) yang otomatis menjadi `owner` saat login; di mode demo kosong = `081200000001` |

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

Nomor HP pada `ADMIN_PHONES` otomatis dipromosikan menjadi role `owner` saat
verifikasi OTP. Pemilik melihat tautan **Kelola Toko** di navbar (dan di menu akun)
menuju `/admin`:

- `/admin/products` — cari produk, ubah harga, harga coret, stok, minimal order,
  status tayang, serta kelola foto produk (unggah hingga 8 foto, pilih foto utama,
  dan hapus). Baris dengan stok ≤ 10 ditandai.
- `/admin/promos` — buat dan ubah voucher toko: kode, deskripsi, diskon persentase
  atau nominal, minimum transaksi, maksimum diskon, periode, kuota total, batas per
  pengguna, serta aktif/nonaktif.

Semua mutasi lewat route owner-only (`/api/admin/products`,
`/api/admin/products/images`, `/api/admin/promos`) yang memeriksa sesi `owner` dan
origin request. Foto produk diunggah ke bucket Storage publik bernama `products`
(maksimal 8 foto per produk, 4 MB per foto; JPG/PNG/WEBP/AVIF). Di mode demo foto
disimpan sebagai data URL in-memory sehingga tidak memerlukan Supabase; seed demo
juga memuat beberapa foto SVG bawaan untuk produk unggulan. Di mode demo,
`ADMIN_PHONES` kosong berarti login dengan `081200000001` sudah cukup untuk
membuka panel; tanpa mode demo isi variabel ini di `.env.local` lalu login ulang
agar role diperbarui.

Halaman detail produk menampilkan galeri: tombol panah, thumbnail, navigasi keyboard,
dan geser (swipe) di layar sentuh. Foto dengan tanda **Utama** dipakai sebagai cover
kartu produk di beranda dan katalog.

## Alur pembeli

`/` → `/products` → `/products/[slug]` → `/cart` → `/checkout` (pilih alamat +
kendaraan pengiriman) → `/payment/[id]` (Snap atau transfer manual) → `/orders`
→ `/orders/[number]` (termasuk pembatalan selama status masih `pending_payment`).

Pemilik toko memakai `/admin/products`, `/admin/orders`, `/admin/shipping`, dan
`/admin/promos`. Tab **Pengiriman** mengatur nama, tarif, urutan, dan status aktif
kendaraan; tab **Pesanan** menampilkan semua pesanan pembeli beserta kendaraan,
alamat, dan status pembayarannya.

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

Tanpa kredensial Midtrans, checkout tetap membuat pesanan berstatus
`pending_payment` dan halaman pembayaran menampilkan instruksi transfer bank dari
`storeConfig.bankAccounts`.

## Checklist sebelum deploy

- [ ] `npm run check` dan `npm run test:db` bersih (lint, tsc, i18n, client boundary, SQL)
- [ ] `npm run build` sukses
- [ ] `DEMO_MODE` kosong/`false` (mode demo hanya untuk showcase, bukan produksi toko asli)
- [ ] Migrasi + seed sudah diterapkan ke project Supabase produksi
- [ ] `AUTH_OTP_DEV_MODE=false`, `AUTH_SECRET` acak ≥32 karakter
- [ ] `MIDTRANS_IS_PRODUCTION=true` dan URL notifikasi terdaftar
- [ ] RLS aktif pada semua tabel (lihat `supabase/migrations/0003_rls.sql`)
- [ ] Bucket Storage produk dibuat dan host-nya diizinkan di `next.config.mjs`
