/**
 * Colour variants (`product_variants`, `variant_images`, `cart_items.variant_id`)
 * are added by `supabase/migrations/0008_product_variants.sql`. While that
 * migration has not been applied, every PostgREST embed of those relations fails
 * with PGRST200/PGRST205, which would take the whole catalogue and the owner
 * panel down.
 *
 * `supportsProductVariants()` (see `src/lib/schema-support.ts`) probes the
 * schema once and lets the services fall back to the pre-variant selects, so
 * price/stock management and checkout keep working (without colour options)
 * until the migration is applied.
 *
 * Server-only. Never import this module from a client component.
 */
export {
  supportsProductVariants,
  supportsProductMerchandising,
  supportsVariantDetails,
} from '@/lib/schema-support';