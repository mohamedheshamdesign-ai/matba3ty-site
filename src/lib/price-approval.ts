// Price-approval center logic, shared by the dashboard and the server so
// the «اعتماد الأسعار» lock means the same thing in both places.
//
// A visible detailed-price product counts as priced when the customer can
// actually see a valid price for it:
// - automatic pricing: the engine computes a valid (> 0) price for at
//   least one real choice combination;
// - fixed pricing: a priced combination, pack, or declared starting price.
// Quote-mode products never block approval. While any visible detailed
// product is unpriced, prices cannot be approved (server-enforced).
import type { ShopConfig } from "./schema";
import { autoStartingPrice } from "./auto-pricing";
import { resolveCustomerChoices } from "./customer-choices";
import { startingPriceInfo } from "./discovery";

type Product = ShopConfig["products"][number];

export interface PriceApprovalSummary {
  priced: { product: Product; price: number; automatic: boolean }[];
  quote: Product[];
  missing: { product: Product; reason: string }[];
  /** True while approval must stay locked. */
  blocked: boolean;
}

export function priceApprovalSummary(config: ShopConfig): PriceApprovalSummary {
  const priced: PriceApprovalSummary["priced"] = [];
  const quote: Product[] = [];
  const missing: PriceApprovalSummary["missing"] = [];
  for (const product of config.products.filter((item) => item.active)) {
    if (product.saleMode === "quote") {
      quote.push(product);
      continue;
    }
    if (product.pricingMode === "auto") {
      const price = autoStartingPrice(config, product);
      if (price !== null) priced.push({ product, price, automatic: true });
      else
        missing.push({
          product,
          reason: "التسعير الأوتوماتيك لسه مش مطلّع سعر — راجع تكلفة الورق والطباعة والحد الأدنى.",
        });
      continue;
    }
    const info = startingPriceInfo({
      ...product,
      customerChoices: resolveCustomerChoices(config, product),
    });
    if (info) priced.push({ product, price: info.price, automatic: false });
    else
      missing.push({
        product,
        reason: "مفيش سعر بداية — العميل هيشوف «اسألنا على واتساب».",
      });
  }
  return { priced, quote, missing, blocked: missing.length > 0 };
}
