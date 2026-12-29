/** The one shape of product pictures in the shop (shop.css, .artwork). */
export const SHOP_RATIO = 4 / 3;

/** How much of a picture the shop's 4:3 frame cuts, in percent, and whether
 * it is taken from the sides or from the top and bottom. */
export function cutShare(width: number, height: number): { share: number; across: boolean } {
  if (!(width > 0 && height > 0)) return { share: 0, across: false };
  const ratio = width / height, across = ratio > SHOP_RATIO;
  return { share: Math.round((1 - (across ? SHOP_RATIO / ratio : ratio / SHOP_RATIO)) * 100), across };
}
