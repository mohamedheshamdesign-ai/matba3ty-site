// How a product's size reads, for the shop pages. Working the size out lives
// in product-size.ts, so none of the pricing code reaches the browser.
type Shown = { pricedSize?: string; sizeUnconfirmed?: boolean };

export const SIZE_NOTE = "المقاس بنأكده معاك قبل الطباعة";
/** The size as one line of the chosen specs. */
export const sizeOption = (product: Shown): string =>
  product.pricedSize ? `المقاس: ${product.pricedSize}` : product.sizeUnconfirmed ? "المقاس: محتاج تأكيد" : "";
/** «A5» out of «A5 (14.8 × 21 سم)», for the narrow line on a card. */
export const shortSize = (size?: string): string => /^(A\d)\b/.exec(size ?? "")?.[1] ?? size ?? "";
export const englishSize = (size: string): string =>
  size.replace(/\s*سم(?![\u0621-\u064A])/g, " cm").replace(/\s*متر(?![\u0621-\u064A])/g, " m").replace(/\s*مم(?![\u0621-\u064A])/g, " mm");
