import type { ProductUnit } from '@/types';

/**
 * Unit options for the owner panel. Shared by the zod schemas
 * (`src/lib/validation.ts`) and the client-side product form.
 */
export const PRODUCT_UNITS = [
  'sak',
  'kg',
  'batang',
  'meter',
  'm2',
  'm3',
  'buah',
  'lembar',
  'dus',
  'unit',
] as const satisfies readonly ProductUnit[];
