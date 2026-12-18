import { storeConfig } from '@/config/store-config';
import { demoProductGallery, type DemoGallerySpec } from '@/lib/demo/dummy-images';
import type {
  Category,
  DeliverySettings,
  DeliveryTimeSlot,
  Product,
  PromoCode,
  ShippingVehicle,
  VariantImage,
} from '@/types';

/**
 * Demo catalogue mirrored from `supabase/seed.sql`.
 * IDs are stable strings (not UUIDs) because they never touch Postgres.
 */

export const DEMO_CATEGORIES: Category[] = [
  {
    id: 'cat-semen-beton',
    slug: 'semen-beton',
    name_id: 'Semen & Beton',
    name_en: 'Cement & Concrete',
    description_id: 'Semen Portland, mortar, dan campuran beton siap pakai.',
    description_en: 'Portland cement, mortar and ready-mix concrete.',
    icon: 'Package',
    sort_order: 1,
    is_active: true,
  },
  {
    id: 'cat-besi-baja',
    slug: 'besi-baja',
    name_id: 'Besi & Baja',
    name_en: 'Steel & Rebar',
    description_id: 'Besi beton, wiremesh, dan profil baja ringan.',
    description_en: 'Rebar, wiremesh and light steel profiles.',
    icon: 'Ruler',
    sort_order: 2,
    is_active: true,
  },
  {
    id: 'cat-pasir-batu',
    slug: 'pasir-batu',
    name_id: 'Pasir & Batu',
    name_en: 'Sand & Stone',
    description_id: 'Pasir pasang, pasir beton, batu kali, dan split.',
    description_en: 'Masonry sand, concrete sand, river stone and gravel.',
    icon: 'Mountain',
    sort_order: 3,
    is_active: true,
  },
  {
    id: 'cat-bata-blok',
    slug: 'bata-blok',
    name_id: 'Bata & Blok',
    name_en: 'Brick & Block',
    description_id: 'Bata merah, batako, dan hebel AAC.',
    description_en: 'Red brick, concrete block and AAC panels.',
    icon: 'Grid2X2',
    sort_order: 4,
    is_active: true,
  },
  {
    id: 'cat-cat-finishing',
    slug: 'cat-finishing',
    name_id: 'Cat & Finishing',
    name_en: 'Paint & Finishing',
    description_id: 'Cat tembok, cat kayu, dan bahan finishing.',
    description_en: 'Wall paint, wood paint and finishing materials.',
    icon: 'Paintbrush',
    sort_order: 5,
    is_active: true,
  },
  {
    id: 'cat-keramik-granit',
    slug: 'keramik-granit',
    name_id: 'Keramik & Granit',
    name_en: 'Tiles & Granite',
    description_id: 'Keramik lantai, keramik dinding, dan granit tile.',
    description_en: 'Floor tiles, wall tiles and granite tiles.',
    icon: 'LayoutGrid',
    sort_order: 6,
    is_active: true,
  },
];

type DemoProductSeed = Omit<Product, 'category' | 'product_images' | 'created_at' | 'updated_at'> & {
  created_at: string;
};

/**
 * Only a few featured products get generated demo photos. The rest keep the
 * placeholder so the empty state and owner upload flow remain easy to test.
 */
const DEMO_PRODUCT_GALLERY: Record<string, DemoGallerySpec> = {
  'prd-semen-portland-tiga-roda-50-kg': {
    kind: 'cement',
    brand: 'Tiga Roda',
    title: 'Semen Portland',
    subtitle: '50 kg • Komposit',
  },
  'prd-besi-beton-ulir-13-mm-sni': {
    kind: 'rebar',
    brand: 'Krakatau Steel',
    title: 'Besi Beton Ulir D13',
    subtitle: '12 meter • SNI',
  },
  'prd-cat-tembok-dulux-pentalite-25-kg': {
    kind: 'paint',
    brand: 'Dulux',
    title: 'Pentalite',
    subtitle: '25 kg • Interior / Eksterior',
    palette: {
      from: '#EEF5FF',
      to: '#BCD7F7',
      accent: '#1D4ED8',
      deep: '#172554',
    },
  },
  'prd-keramik-lantai-roman-60x60-putih': {
    kind: 'tile',
    brand: 'Roman',
    title: 'Keramik Lantai',
    subtitle: '60 × 60 cm • Glossy White',
    palette: {
      from: '#FBF8F3',
      to: '#DDD2C3',
      accent: '#B45309',
      deep: '#3F3A34',
    },
  },
};

interface DemoVariantSeed {
  id: string;
  name_id: string;
  name_en: string;
  sku: string;
  color_hex: string;
  /** Null inherits `products.price`. */
  price: number | null;
  stock: number;
}

/**
 * Colour options for a couple of demo products so the variant UI, cart and
 * checkout flow can be exercised without Postgres.
 */
const DEMO_PRODUCT_VARIANTS: Record<string, DemoVariantSeed[]> = {
  'prd-cat-tembok-dulux-pentalite-25-kg': [
    {
      id: 'var-dlx-pnt25-putih',
      name_id: 'Putih',
      name_en: 'White',
      sku: 'CAT-DLX-PNT25-WHT',
      color_hex: '#F4F4EF',
      price: null,
      stock: 40,
    },
    {
      id: 'var-dlx-pnt25-krem',
      name_id: 'Krem Muda',
      name_en: 'Soft Cream',
      sku: 'CAT-DLX-PNT25-CRM',
      color_hex: '#EFE3CB',
      price: 765000,
      stock: 28,
    },
    {
      id: 'var-dlx-pnt25-abu',
      name_id: 'Abu Muda',
      name_en: 'Light Grey',
      sku: 'CAT-DLX-PNT25-GRY',
      color_hex: '#D7D9DC',
      price: 765000,
      stock: 22,
    },
  ],
  'prd-cat-kayu-avitex-1-kg': [
    {
      id: 'var-avt-kyu1-hitam',
      name_id: 'Hitam',
      name_en: 'Black',
      sku: 'CAT-AVT-KYU1-BLK',
      color_hex: '#1F1F1F',
      price: null,
      stock: 60,
    },
    {
      id: 'var-avt-kyu1-cokelat',
      name_id: 'Cokelat',
      name_en: 'Brown',
      sku: 'CAT-AVT-KYU1-BRN',
      color_hex: '#6B4226',
      price: 72000,
      stock: 55,
    },
  ],
};

function demoVariantImages(
  productId: string,
  variant: DemoVariantSeed,
  gallery: DemoGallerySpec | undefined,
): VariantImage[] {
  if (!gallery) return [];

  const spec: DemoGallerySpec = {
    ...gallery,
    subtitle: `${variant.name_en} • ${gallery.subtitle}`,
  };

  return demoProductGallery(`${productId}-${variant.id}`, spec).map((image, index) => ({
    id: `vimg-${variant.id}-${index + 1}`,
    variant_id: variant.id,
    url: image.url,
    alt: image.alt,
    sort_order: index,
    is_primary: index === 0,
  }));
}

function product(seed: DemoProductSeed): Product {
  const gallery = DEMO_PRODUCT_GALLERY[seed.id];
  const variantSeeds = DEMO_PRODUCT_VARIANTS[seed.id] ?? [];

  return {
    ...seed,
    product_images: gallery ? demoProductGallery(seed.id, gallery) : [],
    product_variants: variantSeeds.map((variant, index) => ({
      id: variant.id,
      product_id: seed.id,
      name_id: variant.name_id,
      name_en: variant.name_en,
      color_hex: variant.color_hex,
      sku: variant.sku,
      price: variant.price,
      compare_price: null,
      stock: variant.stock,
      min_order: 1,
      description: null,
      is_active: true,
      sort_order: index,
      created_at: seed.created_at,
      updated_at: seed.created_at,
      variant_images: demoVariantImages(seed.id, variant, gallery),
    })),
    updated_at: seed.created_at,
  };
}

export const DEMO_PRODUCTS: Product[] = [
  product({
    id: 'prd-semen-portland-tiga-roda-50-kg',
    category_id: 'cat-semen-beton',
    sku: 'SMN-TRD-50',
    slug: 'semen-portland-tiga-roda-50-kg',
    name_id: 'Semen Portland Tiga Roda 50 kg',
    name_en: 'Tiga Roda Portland Cement 50 kg',
    description_id:
      'Semen Portland komposit kemasan 50 kg, cocok untuk cor, plester, dan pasangan bata. Kuat tekan tinggi dan mudah diaplikasikan.',
    description_en:
      'Composite Portland cement in 50 kg bags for casting, plastering and brickwork. High compressive strength and easy to work with.',
    price: 68500,
    compare_at_price: 72000,
    unit: 'sak',
    stock: 480,
    min_order: 5,
    brand: 'Tiga Roda',
    is_active: true,
    is_featured: true,
    sold_count: 128,
    created_at: '2025-11-15T08:00:00.000Z',
  }),
  product({
    id: 'prd-semen-gresik-40-kg',
    category_id: 'cat-semen-beton',
    sku: 'SMN-GRS-40',
    slug: 'semen-gresik-40-kg',
    name_id: 'Semen Gresik 40 kg',
    name_en: 'Gresik Cement 40 kg',
    description_id:
      'Semen Portland tipe I kemasan 40 kg untuk pekerjaan struktur umum dan pasangan.',
    description_en:
      'Type I Portland cement, 40 kg bag, for general structural and masonry work.',
    price: 55000,
    compare_at_price: null,
    unit: 'sak',
    stock: 320,
    min_order: 10,
    brand: 'Semen Gresik',
    is_active: true,
    is_featured: false,
    sold_count: 96,
    created_at: '2025-10-28T08:00:00.000Z',
  }),
  product({
    id: 'prd-besi-beton-polos-8-mm-sni',
    category_id: 'cat-besi-baja',
    sku: 'BSI-PLS-08',
    slug: 'besi-beton-polos-8-mm-sni',
    name_id: 'Besi Beton Polos 8 mm SNI (12 m)',
    name_en: 'Plain Rebar 8 mm SNI (12 m)',
    description_id:
      'Besi beton polos diameter 8 mm panjang 12 meter, bersertifikat SNI untuk kolom dan sloof rumah tinggal.',
    description_en:
      'Plain rebar 8 mm diameter, 12 metre length, SNI certified for columns and house foundations.',
    price: 92000,
    compare_at_price: 98000,
    unit: 'batang',
    stock: 240,
    min_order: 5,
    brand: 'Krakatau Steel',
    is_active: true,
    is_featured: false,
    sold_count: 210,
    created_at: '2025-10-20T08:00:00.000Z',
  }),
  product({
    id: 'prd-besi-beton-ulir-13-mm-sni',
    category_id: 'cat-besi-baja',
    sku: 'BSI-ULR-13',
    slug: 'besi-beton-ulir-13-mm-sni',
    name_id: 'Besi Beton Ulir 13 mm SNI (12 m)',
    name_en: 'Deformed Rebar 13 mm SNI (12 m)',
    description_id:
      'Besi beton ulir D13 panjang 12 meter untuk struktur bertulang dengan daya lekat beton lebih baik.',
    description_en:
      'Deformed rebar D13, 12 metre length, for reinforced structures with better concrete bonding.',
    price: 215000,
    compare_at_price: 232000,
    unit: 'batang',
    stock: 150,
    min_order: 2,
    brand: 'Krakatau Steel',
    is_active: true,
    is_featured: true,
    sold_count: 74,
    created_at: '2025-11-25T08:00:00.000Z',
  }),
  product({
    id: 'prd-pasir-pasang-cimangkok-1-m3',
    category_id: 'cat-pasir-batu',
    sku: 'PSR-PSG-01',
    slug: 'pasir-pasang-cimangkok-1-m3',
    name_id: 'Pasir Pasang Cimangkok 1 m3',
    name_en: 'Cimangkok Masonry Sand 1 m3',
    description_id:
      'Pasir pasang berkualitas dengan kadar lumpur rendah, ideal untuk plesteran dan pasangan bata.',
    description_en:
      'Quality masonry sand with low silt content, ideal for plastering and brickwork.',
    price: 385000,
    compare_at_price: null,
    unit: 'm3',
    stock: 60,
    min_order: 1,
    brand: storeConfig.name,
    is_active: true,
    is_featured: false,
    sold_count: 45,
    created_at: '2025-09-30T08:00:00.000Z',
  }),
  product({
    id: 'prd-batu-kali-belah-1-m3',
    category_id: 'cat-pasir-batu',
    sku: 'BTU-KLI-01',
    slug: 'batu-kali-belah-1-m3',
    name_id: 'Batu Kali Belah 1 m3',
    name_en: 'Split River Stone 1 m3',
    description_id: 'Batu kali belah ukuran 10-20 cm untuk pondasi menerus dan penahan tanah.',
    description_en: 'River stone, 10-20 cm, for strip foundations and retaining walls.',
    price: 420000,
    compare_at_price: null,
    unit: 'm3',
    stock: 48,
    min_order: 1,
    brand: storeConfig.name,
    is_active: true,
    is_featured: false,
    sold_count: 31,
    created_at: '2025-09-22T08:00:00.000Z',
  }),
  product({
    id: 'prd-bata-merah-press-jumbo',
    category_id: 'cat-bata-blok',
    sku: 'BTA-MRH-JMB',
    slug: 'bata-merah-press-jumbo',
    name_id: 'Bata Merah Press Jumbo',
    name_en: 'Jumbo Pressed Red Brick',
    description_id:
      'Bata merah press ukuran jumbo dengan dimensi seragam sehingga menghemat mortar pasangan.',
    description_en: 'Jumbo pressed red brick with uniform dimensions to reduce mortar usage.',
    price: 1400,
    compare_at_price: 1600,
    unit: 'buah',
    stock: 8000,
    min_order: 100,
    brand: storeConfig.name,
    is_active: true,
    is_featured: false,
    sold_count: 5400,
    created_at: '2025-08-18T08:00:00.000Z',
  }),
  product({
    id: 'prd-batako-semen-40x20x10',
    category_id: 'cat-bata-blok',
    sku: 'BTK-SMN-4020',
    slug: 'batako-semen-40x20x10',
    name_id: 'Batako Semen 40 x 20 x 10 cm',
    name_en: 'Cement Block 40 x 20 x 10 cm',
    description_id:
      'Batako press mesin ukuran 40 x 20 x 10 cm, kuat dan presisi untuk dinding non-struktural.',
    description_en:
      'Machine-pressed cement block, 40 x 20 x 10 cm, strong and precise for non-structural walls.',
    price: 4200,
    compare_at_price: null,
    unit: 'buah',
    stock: 2400,
    min_order: 50,
    brand: storeConfig.name,
    is_active: true,
    is_featured: false,
    sold_count: 1860,
    created_at: '2025-08-05T08:00:00.000Z',
  }),
  product({
    id: 'prd-hebel-aac-75-mm',
    category_id: 'cat-bata-blok',
    sku: 'HBL-AAC-75',
    slug: 'hebel-aac-75-mm',
    name_id: 'Hebel AAC 7,5 x 20 x 60 cm',
    name_en: 'AAC Block 7.5 x 20 x 60 cm',
    description_id:
      'Blok beton aerasi ringan, cepat dipasang dan memberi isolasi panas yang baik.',
    description_en:
      'Lightweight aerated concrete block, fast to install with good thermal insulation.',
    price: 9800,
    compare_at_price: 10500,
    unit: 'buah',
    stock: 1200,
    min_order: 10,
    brand: 'Citicon',
    is_active: true,
    is_featured: false,
    sold_count: 640,
    created_at: '2025-11-20T08:00:00.000Z',
  }),
  product({
    id: 'prd-cat-tembok-dulux-pentalite-25-kg',
    category_id: 'cat-cat-finishing',
    sku: 'CAT-DLX-PNT25',
    slug: 'cat-tembok-dulux-pentalite-25-kg',
    name_id: 'Cat Tembok Dulux Pentalite 25 kg',
    name_en: 'Dulux Pentalite Wall Paint 25 kg',
    description_id:
      'Cat tembok interior dan eksterior berbahan dasar air, daya tutup baik, dan rendah bau.',
    description_en:
      'Water-based interior and exterior wall paint with good coverage and low odour.',
    price: 745000,
    compare_at_price: 799000,
    unit: 'dus',
    stock: 90,
    min_order: 1,
    brand: 'Dulux',
    is_active: true,
    is_featured: true,
    sold_count: 58,
    created_at: '2025-12-01T08:00:00.000Z',
  }),
  product({
    id: 'prd-cat-kayu-avitex-1-kg',
    category_id: 'cat-cat-finishing',
    sku: 'CAT-AVT-KYU1',
    slug: 'cat-kayu-avitex-1-kg',
    name_id: 'Cat Kayu & Besi Avitex 1 kg',
    name_en: 'Avitex Wood & Metal Paint 1 kg',
    description_id: 'Cat enamel untuk kayu dan besi, hasil akhir mengkilap dan tahan cuaca.',
    description_en:
      'Enamel paint for wood and metal with a glossy, weather-resistant finish.',
    price: 68000,
    compare_at_price: null,
    unit: 'dus',
    stock: 120,
    min_order: 2,
    brand: 'Avitex',
    is_active: true,
    is_featured: false,
    sold_count: 87,
    created_at: '2025-10-10T08:00:00.000Z',
  }),
  product({
    id: 'prd-keramik-lantai-roman-60x60-putih',
    category_id: 'cat-keramik-granit',
    sku: 'KRM-RMN-6060',
    slug: 'keramik-lantai-roman-60x60-putih',
    name_id: 'Keramik Lantai Roman 60 x 60 cm Putih',
    name_en: 'Roman Floor Tile 60 x 60 cm White',
    description_id:
      'Keramik lantai ukuran 60 x 60 cm isi 4 keping per dus (1,44 m2), permukaan glossy.',
    description_en: 'Floor tile 60 x 60 cm, 4 pieces per box (1.44 m2), glossy finish.',
    price: 118000,
    compare_at_price: 129000,
    unit: 'dus',
    stock: 300,
    min_order: 4,
    brand: 'Roman',
    is_active: true,
    is_featured: true,
    sold_count: 152,
    created_at: '2025-12-05T08:00:00.000Z',
  }),
  product({
    id: 'prd-keramik-dinding-25x40-motif',
    category_id: 'cat-keramik-granit',
    sku: 'KRM-DND-2540',
    slug: 'keramik-dinding-25x40-motif',
    name_id: 'Keramik Dinding 25 x 40 cm Motif',
    name_en: 'Wall Tile 25 x 40 cm Patterned',
    description_id:
      'Keramik dinding motif marmer untuk kamar mandi dan dapur, isi 10 keping per dus.',
    description_en:
      'Marble-patterned wall tile for bathrooms and kitchens, 10 pieces per box.',
    price: 78000,
    compare_at_price: null,
    unit: 'dus',
    stock: 240,
    min_order: 4,
    brand: 'Roman',
    is_active: true,
    is_featured: false,
    sold_count: 64,
    created_at: '2025-11-08T08:00:00.000Z',
  }),
];

function daysFromNow(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

/**
 * Owner-managed delivery fleet. The fee is a flat per-order rate; the global
 * free-shipping threshold still applies on top of it.
 */
export const DEMO_SHIPPING_VEHICLES: ShippingVehicle[] = [
  {
    id: 'ship-mobil-kecil',
    name_id: 'Mobil Kecil',
    name_en: 'Small Car',
    description_id: 'Cocok untuk material ringan hingga 1 ton, muat di gang sempit.',
    description_en: 'Best for light materials up to 1 tonne, fits narrow alleys.',
    fee: 50000,
    sort_order: 1,
    is_active: true,
    created_at: '2025-12-01T08:00:00.000Z',
    updated_at: '2025-12-01T08:00:00.000Z',
  },
  {
    id: 'ship-mobil-besar',
    name_id: 'Mobil Besar',
    name_en: 'Large Car',
    description_id: 'Untuk material berat hingga 5 ton seperti pasir, bata, dan besi.',
    description_en: 'For heavy materials up to 5 tonnes such as sand, bricks, and rebar.',
    fee: 150000,
    sort_order: 2,
    is_active: true,
    created_at: '2025-12-01T08:00:00.000Z',
    updated_at: '2025-12-01T08:00:00.000Z',
  },
];

export const DEMO_DELIVERY_SETTINGS: DeliverySettings = {
  is_enabled: true,
  updated_at: '2025-12-01T08:00:00.000Z',
};

/** Default daily delivery hours; the owner can add/edit/remove them in /admin/shipping. */
export const DEMO_DELIVERY_TIME_SLOTS: DeliveryTimeSlot[] = [
  {
    id: 'slot-0800',
    time_of_day: '08:00',
    sort_order: 1,
    is_active: true,
    created_at: '2025-12-01T08:00:00.000Z',
    updated_at: '2025-12-01T08:00:00.000Z',
  },
  {
    id: 'slot-1000',
    time_of_day: '10:00',
    sort_order: 2,
    is_active: true,
    created_at: '2025-12-01T08:00:00.000Z',
    updated_at: '2025-12-01T08:00:00.000Z',
  },
  {
    id: 'slot-1300',
    time_of_day: '13:00',
    sort_order: 3,
    is_active: true,
    created_at: '2025-12-01T08:00:00.000Z',
    updated_at: '2025-12-01T08:00:00.000Z',
  },
  {
    id: 'slot-1600',
    time_of_day: '16:00',
    sort_order: 4,
    is_active: true,
    created_at: '2025-12-01T08:00:00.000Z',
    updated_at: '2025-12-01T08:00:00.000Z',
  },
];

export const DEMO_PROMOS: PromoCode[] = [
  {
    id: 'promo-hemat10',
    code: 'HEMAT10',
    description_id: 'Diskon 10% maksimal Rp150.000 untuk belanja minimal Rp1.000.000.',
    description_en: '10% off up to IDR 150,000 with a minimum spend of IDR 1,000,000.',
    discount_type: 'percentage',
    discount_value: 10,
    min_transaction: 1000000,
    max_discount: 150000,
    starts_at: daysFromNow(-1),
    ends_at: daysFromNow(90),
    usage_limit: 100,
    per_user_limit: 1,
    scope: 'all',
    product_ids: [],
    category_ids: [],
    is_active: true,
    used_count: 0,
  },
  {
    id: 'promo-gratisongkir',
    code: 'GRATISONGKIR',
    description_id: 'Potongan Rp50.000 untuk belanja minimal Rp500.000.',
    description_en: 'IDR 50,000 off with a minimum spend of IDR 500,000.',
    discount_type: 'fixed',
    discount_value: 50000,
    min_transaction: 500000,
    max_discount: null,
    starts_at: daysFromNow(-1),
    ends_at: daysFromNow(60),
    usage_limit: null,
    per_user_limit: 2,
    scope: 'all',
    product_ids: [],
    category_ids: [],
    is_active: true,
    used_count: 0,
  },
  {
    id: 'promo-semen5',
    code: 'SEMEN5',
    description_id: 'Diskon 5% untuk produk kategori Semen & Beton, maksimal Rp200.000.',
    description_en: '5% off Cement & Concrete products, capped at IDR 200,000.',
    discount_type: 'percentage',
    discount_value: 5,
    min_transaction: 2000000,
    max_discount: 200000,
    starts_at: daysFromNow(-1),
    ends_at: daysFromNow(120),
    usage_limit: 50,
    per_user_limit: 1,
    scope: 'category',
    product_ids: [],
    category_ids: ['cat-semen-beton'],
    is_active: true,
    used_count: 0,
  },
];
