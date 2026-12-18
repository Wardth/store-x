import type { ProductUnit } from '@/types';

/**
 * Katalog referensi material bangunan.
 *
 * This is a read-only suggestion list, NOT the store catalogue: picking an
 * entry only pre-fills the product form (name, brand, category, material type,
 * unit, description). Price and stock are always entered by the owner and stored
 * in `products` — the reference catalogue never holds prices or stock.
 *
 * Images are small generated SVG data URLs so the catalogue works offline and
 * does not need Supabase Storage.
 */
export interface ReferenceProduct {
  id: string;
  name: string;
  brand: string;
  /** Matches `categories.name_id` in `supabase/seed.sql`. */
  category: string;
  materialType: string;
  unit: ProductUnit;
  description: string;
  image: string;
}

type ReferenceSeed = Omit<ReferenceProduct, 'id' | 'image'> & { accent: string };

const REFERENCE_SEEDS: ReferenceSeed[] = [
  {
    name: 'Semen Gresik 40 kg',
    brand: 'Semen Gresik',
    category: 'Semen & Beton',
    materialType: 'Semen',
    unit: 'sak',
    description: 'Semen Portland tipe I kemasan 40 kg untuk pasangan, plester, dan beton umum.',
    accent: '#b45309',
  },
  {
    name: 'Semen Tiga Roda 50 kg',
    brand: 'Tiga Roda',
    category: 'Semen & Beton',
    materialType: 'Semen',
    unit: 'sak',
    description: 'Semen Portland 50 kg untuk konstruksi rumah tinggal dan bangunan bertingkat.',
    accent: '#a16207',
  },
  {
    name: 'Semen Putih 40 kg',
    brand: 'Tiga Roda',
    category: 'Semen & Beton',
    materialType: 'Semen',
    unit: 'sak',
    description: 'Semen putih untuk finishing, nat keramik, dan acian dekoratif.',
    accent: '#64748b',
  },
  {
    name: 'Beton Ready Mix K-300',
    brand: 'Tiga Roda',
    category: 'Semen & Beton',
    materialType: 'Beton',
    unit: 'm3',
    description: 'Beton siap pakai mutu K-300 untuk struktur bangunan.',
    accent: '#57534e',
  },
  {
    name: 'Besi Beton Polos 8 mm',
    brand: 'Krakatau Steel',
    category: 'Besi & Baja',
    materialType: 'Besi Beton',
    unit: 'batang',
    description: 'Besi beton polos diameter 8 mm panjang 12 m (SNI).',
    accent: '#0e7490',
  },
  {
    name: 'Besi Beton Ulir 13 mm',
    brand: 'Krakatau Steel',
    category: 'Besi & Baja',
    materialType: 'Besi Beton',
    unit: 'batang',
    description: 'Besi beton ulir diameter 13 mm panjang 12 m (SNI).',
    accent: '#155e75',
  },
  {
    name: 'Besi Hollow 40x40 mm',
    brand: 'Krakatau Steel',
    category: 'Besi & Baja',
    materialType: 'Besi Profil',
    unit: 'batang',
    description: 'Hollow galvanis 40x40 mm tebal 1,2 mm untuk rangka kanopi dan plafon.',
    accent: '#1e40af',
  },
  {
    name: 'Kawat Bendrat 1 kg',
    brand: 'Krakatau Steel',
    category: 'Besi & Baja',
    materialType: 'Kawat',
    unit: 'kg',
    description: 'Kawat bendrat untuk pengikatan tulangan beton.',
    accent: '#334155',
  },
  {
    name: 'Pasir Beton 1 m3',
    brand: 'Toko Pasir Lokal',
    category: 'Pasir & Batu',
    materialType: 'Pasir',
    unit: 'm3',
    description: 'Pasir beton gradasi baik untuk campuran struktur.',
    accent: '#92700e',
  },
  {
    name: 'Pasir Pasang Cimangkok 1 m3',
    brand: 'Toko Pasir Lokal',
    category: 'Pasir & Batu',
    materialType: 'Pasir',
    unit: 'm3',
    description: 'Pasir pasang halus untuk plester dan acian.',
    accent: '#a16207',
  },
  {
    name: 'Batu Kali Belah 1 m3',
    brand: 'Toko Batu Lokal',
    category: 'Pasir & Batu',
    materialType: 'Batu',
    unit: 'm3',
    description: 'Batu kali belah untuk pondasi dan bronjong.',
    accent: '#475569',
  },
  {
    name: 'Batu Split 1-2 cm 1 m3',
    brand: 'Toko Batu Lokal',
    category: 'Pasir & Batu',
    materialType: 'Batu',
    unit: 'm3',
    description: 'Batu split ukuran 1-2 cm untuk campuran beton.',
    accent: '#64748b',
  },
  {
    name: 'Bata Merah Press Jumbo',
    brand: 'Bata Lokal',
    category: 'Bata & Blok',
    materialType: 'Bata',
    unit: 'buah',
    description: 'Bata merah press ukuran jumbo untuk dinding.',
    accent: '#b91c1c',
  },
  {
    name: 'Batako Semen 40x20x10 cm',
    brand: 'Batako Lokal',
    category: 'Bata & Blok',
    materialType: 'Batako',
    unit: 'buah',
    description: 'Batako semen pejal ukuran 40x20x10 cm.',
    accent: '#6b7280',
  },
  {
    name: 'Hebel AAC 7,5 cm',
    brand: 'Grand Elephant',
    category: 'Bata & Blok',
    materialType: 'Hebel',
    unit: 'm3',
    description: 'Bata ringan AAC tebal 7,5 cm ukuran 60x20 cm.',
    accent: '#94a3b8',
  },
  {
    name: 'Cat Tembok Interior 5 kg',
    brand: 'Dulux',
    category: 'Cat & Finishing',
    materialType: 'Cat',
    unit: 'dus',
    description: 'Cat tembok interior kemasan 5 kg, hasil akhir matt.',
    accent: '#1d4ed8',
  },
  {
    name: 'Cat Tembok Eksterior 5 kg',
    brand: 'Dulux',
    category: 'Cat & Finishing',
    materialType: 'Cat',
    unit: 'dus',
    description: 'Cat tembok eksterior tahan cuaca kemasan 5 kg.',
    accent: '#0369a1',
  },
  {
    name: 'Cat Kayu 1 kg',
    brand: 'Avitex',
    category: 'Cat & Finishing',
    materialType: 'Cat',
    unit: 'buah',
    description: 'Cat kayu dan besi kemasan 1 kg.',
    accent: '#7c3aed',
  },
  {
    name: 'Keramik Lantai Roman 60x60 cm',
    brand: 'Roman',
    category: 'Keramik & Granit',
    materialType: 'Keramik',
    unit: 'dus',
    description: 'Keramik lantai ukuran 60x60 cm, isi 4 pcs per dus.',
    accent: '#9a3412',
  },
  {
    name: 'Keramik Dinding 25x40 cm',
    brand: 'Roman',
    category: 'Keramik & Granit',
    materialType: 'Keramik',
    unit: 'dus',
    description: 'Keramik dinding ukuran 25x40 cm untuk kamar mandi dan dapur.',
    accent: '#0f766e',
  },
  {
    name: 'Granit Tile 60x60 cm',
    brand: 'Indogress',
    category: 'Keramik & Granit',
    materialType: 'Granit',
    unit: 'dus',
    description: 'Granit tile ukuran 60x60 cm, isi 4 pcs per dus.',
    accent: '#374151',
  },
];

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Small generated SVG thumbnail (data URL) so reference entries need no storage. */
function referenceImage(seed: ReferenceSeed): string {
  const lines = seed.name.split(' ').slice(0, 3);
  const text = lines
    .map(
      (line, index) =>
        `<text x="24" y="${140 + index * 26}" font-family="Arial, sans-serif" font-size="22" font-weight="600" fill="#ffffff">${escapeXml(line)}</text>`,
    )
    .join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
<stop offset="0" stop-color="${seed.accent}" stop-opacity="0.95"/>
<stop offset="1" stop-color="${seed.accent}" stop-opacity="0.65"/>
</linearGradient></defs>
<rect width="240" height="240" fill="url(#g)"/>
<rect x="16" y="16" width="208" height="208" rx="18" fill="none" stroke="#ffffff" stroke-opacity="0.35" stroke-width="2"/>
<text x="24" y="62" font-family="Arial, sans-serif" font-size="16" font-weight="700" fill="#ffffff" fill-opacity="0.85">${escapeXml(seed.materialType.toUpperCase())}</text>
${text}
<text x="24" y="222" font-family="Arial, sans-serif" font-size="14" fill="#ffffff" fill-opacity="0.85">${escapeXml(seed.brand)}</text>
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export const REFERENCE_CATALOG: ReferenceProduct[] = REFERENCE_SEEDS.map((seed, index) => ({
  id: `ref-${index + 1}`,
  name: seed.name,
  brand: seed.brand,
  category: seed.category,
  materialType: seed.materialType,
  unit: seed.unit,
  description: seed.description,
  image: referenceImage(seed),
}));

/**
 * Searches by name, brand, category and material type — the four fields asked
 * for by the owner panel search box (case-insensitive).
 */
export function searchReferenceCatalog(term: string): ReferenceProduct[] {
  const needle = term.trim().toLowerCase();
  if (!needle) return REFERENCE_CATALOG;
  const words = needle.split(/\s+/).filter(Boolean);
  return REFERENCE_CATALOG.filter((entry) => {
    const haystack =
      `${entry.name} ${entry.brand} ${entry.category} ${entry.materialType}`.toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}
