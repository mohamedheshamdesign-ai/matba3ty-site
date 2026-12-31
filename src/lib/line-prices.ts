import "server-only";
import { isShown } from "./product-visibility";
import Decimal from "decimal.js";
import { z } from "zod";
import { lineSchema, type LineInput, type ShopConfig } from "./schema";
import { publicQuote } from "./pricing";
import { anchorBase, priceIsPreliminary } from "./approved-prices";
import { approvedStart } from "./price-approval";
import { resolveCustomerChoices } from "./customer-choices";
import { fixProductName } from "./display-text";
import { isOfferId } from "./offers";
import { offerProducts } from "./offer-products";

// The browser remembers what the customer picked, never what it costs.
// Product-page and cart lines are priced here from the current dashboard data before it
// is shown, totalled, sent on WhatsApp or recorded, so a price changed in
// the dashboard can never leave the shop at its old value.

export const linePricesLine = z.object({
  key: z.string().min(1).max(80),
  /** Whole repeats of the chosen quantity (older saved carts only). */
  packs: z.number().int().min(1).max(50).default(1),
  line: z.unknown(),
});
export const linePricesInput = z.object({
  lines: z.array(linePricesLine).min(1).max(20),
  /** Where the job goes and the code typed in the cart. Neither changes the
   * price of a line; they only complete the total. */
  governorate: z.string().trim().max(60).default(""),
  coupon: z.string().trim().max(30).default(""),
});

export interface LinePrice {
  key: string;
  /** priced: current price. quote: the price needs confirming on WhatsApp.
   * unavailable: the product is gone. changed: its choices changed. */
  status: "priced" | "quote" | "unavailable" | "changed";
  slug?: string;
  name?: string;
  options?: string;
  quantity?: number;
  price: string | null;
  preliminary: boolean;
}

export function priceOneLine(
  config: ShopConfig,
  line: LineInput,
  packs = 1,
): Omit<LinePrice, "key"> {
  const product = [...offerProducts(config), ...config.products].find((item) => item.id === line.productId);
  if (!product || !isShown(product))
    return { status: "unavailable", price: null, preliminary: false };
  const identity = { slug: product.slug, name: fixProductName(product.name) };
  try {
    const quote = publicQuote(config, line);
    const quantity = quote.quantity * packs;
    if (quote.price === null)
      return { ...identity, status: "quote", options: quote.options, quantity, price: null, preliminary: false };
    const price = new Decimal(quote.price).times(packs);
    const start = approvedStart(config, product);
    return {
      ...identity,
      status: "priced",
      options: quote.options,
      quantity,
      price: price.toString(),
      // The owner typed the offer's price as the price of exactly this.
      preliminary: !isOfferId(product.id) && !(start && start.quantity === quantity && price.eq(start.price)) && priceIsPreliminary({
        pricesVerified: config.settings.pricesVerified,
        slug: product.slug,
        quantity,
        price: price.toNumber(),
        base: anchorBase({ ...product, customerChoices: resolveCustomerChoices(config, product) }),
      }),
    };
  } catch {
    // The saved choices no longer match the product; keep the line visible
    // so the customer can pick again instead of losing it.
    return { ...identity, status: "changed", price: null, preliminary: false };
  }
}

export function priceLines(
  config: ShopConfig,
  lines: z.infer<typeof linePricesInput>["lines"],
): LinePrice[] {
  return lines.map(({ key, packs, line }) => {
    const parsed = lineSchema.safeParse(line);
    return parsed.success
      ? { key, ...priceOneLine(config, parsed.data, packs) }
      : { key, status: "changed", price: null, preliminary: false };
  });
}
