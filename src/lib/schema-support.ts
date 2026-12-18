import { isDemoMode } from '@/lib/demo/mode';
import { tryGetSupabaseAdmin } from '@/lib/supabase/server';

/**
 * Schema probes for migrations that may not be applied yet.
 *
 * `supportsProductVariants()` — migration 0008 (product_variants, variant_images).
 * `supportsProductMerchandising()` — migration 0009 (products.cost_price,
 * price_unit, stock_unit, low_stock_threshold, material_type, is_visible).
 *
 * Each probe runs one cheap query, caches the answer, and lets the services fall
 * back to the pre-migration selects/inserts so the catalogue and the owner panel
 * keep working until the SQL has been applied.
 */
interface Probe {
  value: boolean | null;
  at: number;
  warned: boolean;
}

/** A missing schema is re-probed after this delay so a fresh migration wins. */
const RECHECK_MS = 10 * 1000;

function createProbe(
  probeTable: string,
  probeColumn: string,
  warnMessage: string,
): () => Promise<boolean> {
  const state: Probe = { value: null, at: 0, warned: false };

  return async function supports(): Promise<boolean> {
    // Demo mode keeps everything in memory: every feature is available.
    if (isDemoMode()) return true;

    const admin = tryGetSupabaseAdmin();
    if (!admin) return false;

    const now = Date.now();
    if (state.value !== null && (state.value || now - state.at < RECHECK_MS)) {
      return state.value;
    }

    const { error } = await admin.from(probeTable).select(probeColumn).limit(1);
    const available = !error;
    state.value = available;
    state.at = now;

    if (!available && !state.warned) {
      state.warned = true;
      console.warn(warnMessage);
    }

    return available;
  };
}

/** 0008: colour variants (`product_variants`, `variant_images`, `cart_items.variant_id`). */
export const supportsProductVariants = createProbe(
  'product_variants',
  'id',
  '[schema] product_variants is missing — apply supabase/migrations/0008_product_variants.sql. ' +
    'Using variant-less queries until then.',
);

/** 0009: merchandising columns on `products` (cost price, units, visibility, ...). */
export const supportsProductMerchandising = createProbe(
  'products',
  'is_visible',
  '[schema] products merchandising columns are missing — apply ' +
    'supabase/migrations/0009_product_merchandising.sql. Using legacy product columns until then.',
);

/** 0010: variant detail columns (`description`, `compare_price`, `min_order`). */
export const supportsVariantDetails = createProbe(
  'product_variants',
  'min_order',
  '[schema] product_variants detail columns are missing — apply ' +
    'supabase/migrations/0010_product_variant_details.sql. Variant descriptions, compare ' +
    'prices and minimum orders stay disabled until then.',
);
