/**
 * Label for an order line: the colour option snapshot is appended to the
 * product name so buyers and the owner can tell variants apart.
 */
export function orderItemName(item: {
  product_name: string;
  variant_name?: string | null;
}): string {
  return item.variant_name ? `${item.product_name} (${item.variant_name})` : item.product_name;
}
