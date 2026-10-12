/**
 * Tax id to preselect on a document line when a product is picked. The product's own tax wins when
 * it is one of the options offered by the line's select (active taxes of the right scope). Otherwise
 * the line keeps its current tax. Pure, so it is unit-tested.
 */
export function prefillTaxId(
  productTaxId: string | null | undefined,
  currentTaxId: string,
  allowedTaxIds: readonly string[],
): string {
  if (productTaxId && allowedTaxIds.includes(productTaxId)) return productTaxId;
  return currentTaxId;
}
