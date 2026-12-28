/** Whether customers can see a product.
 *
 * A quote product used to show even when it was archived, because older
 * stored quote products never had the `inquiries` flag. Those must stay on
 * the shop, so archiving now writes `hidden` instead of relying on it. */
export const isShown = (product: {
  active?: boolean;
  inquiries?: boolean;
  saleMode?: string;
  hidden?: boolean;
}): boolean =>
  !!product.active || !!product.inquiries || (product.saleMode === "quote" && !product.hidden);
