/**
 * Automatic SKU helpers shared by the owner panel and the server services.
 *
 * Product and colour SKUs are optional in the forms: when the owner leaves the
 * SKU box empty the server fills it with `autoProductSku()` /
 * `autoVariantSku()`. The owner can still type their own SKU at any time.
 */

const SKU_PATTERN = /^[A-Z0-9._-]{2,40}$/;

/** Uppercase alphanumeric token of `text`, safe to embed in a SKU. */
export function skuToken(text: string, maxLength = 10): string {
  return text
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9]+/g, '')
    .toUpperCase()
    .slice(0, maxLength);
}

/** Short random suffix so two products with a similar name never share a SKU. */
export function skuSuffix(length = 4): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let index = 0; index < length; index += 1) {
    suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return suffix;
}

/** Preview shown in the form while the SKU box is untouched (no random part). */
export function skuPreview(source: string, fallback = 'PRD'): string {
  return skuToken(source, 10) || fallback;
}

/** Full automatic product SKU: `<token>-<suffix>`, e.g. `KERAMIKROM-A7F3`. */
export function autoProductSku(source: string, fallback = 'PRD'): string {
  return `${skuPreview(source, fallback)}-${skuSuffix()}`;
}

/** Automatic colour SKU derived from the product SKU and the colour name. */
export function autoVariantSku(productSku: string, colorName: string): string {
  const base = skuToken(productSku, 16) || 'PRD';
  const color = skuToken(colorName, 8) || 'WRN';
  return `${base}-${color}`.slice(0, 40);
}

export function isValidSku(value: string): boolean {
  return SKU_PATTERN.test(value.trim().toUpperCase());
}
