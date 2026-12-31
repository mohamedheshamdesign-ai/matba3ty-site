import type { ShopConfig } from "./schema";
import { autoCombinationPrices } from "./auto-pricing";
import { OFFERS_CATEGORY } from "./categories";
import { combinationPriceFor } from "./combination-price";
import { resolveCustomerChoices } from "./customer-choices";
import { fixProductName, fixSalesClaim } from "./display-text";
import { offerMissing, offerText, type Offer, type OfferContent, type OfferItem } from "./offers";
import { productImage } from "./product-image";
import { isShown } from "./product-visibility";

type Product = ShopConfig["products"][number];

/** The products of an offer in today's words. What was written down with the
 * offer speaks only for a product or a choice that is gone since. */
export function offerContents(config: ShopConfig, offer: Pick<Offer, "items">): OfferContent[] {
  return offer.items.map((item) => {
    const product = config.products.find((entry) => entry.id === item.productId);
    const groups = product ? resolveCustomerChoices(config, product) : [];
    const image = product && productImage(product.id, product.image);
    return {
      name: fixProductName(product?.name ?? item.name),
      ...(product && isShown(product) ? { slug: product.slug } : {}),
      ...(image ? { image } : {}),
      specs: item.specs.map((spec) => {
        const group = groups.find((entry) => entry.id === spec.groupId);
        const value = group?.values.find((entry) => entry.id === spec.valueId);
        const label = fixSalesClaim(value?.label ?? spec.label);
        return {
          name: fixSalesClaim(group?.name ?? spec.name),
          label: spec.quantity && /^\d+$/.test(label) ? `${label} قطعة` : label,
          ...(spec.quantity ? { quantity: true as const } : {}),
        };
      }),
      ...(item.note ? { note: item.note } : {}),
    };
  });
}

/** Offers a customer can open, in the owner's order. */
export const shownOffers = (config: ShopConfig): Offer[] =>
  (config.offers ?? []).filter((offer) => offer.visible && !offerMissing(offer));

/** An offer in the shape of a product, so the list, the page, the search and
 * the sitemap treat it like one. It has nothing to choose and one price. */
export function offerProduct(config: ShopConfig, offer: Offer): Product {
  const contents = offerContents(config, offer), names = [...new Set(contents.map((item) => item.name))];
  const first = config.products.find((item) => item.id === offer.items[0]?.productId);
  const pictures = [...new Set([offer.photo, ...contents.map((item) => item.image ?? "")].filter(Boolean))];
  return {
    id: offer.id, slug: offer.id, name: offer.name, description: offer.note, shortDescription: names.join("، "),
    seoTitle: offer.name, seoDescription: `${offer.name} من مطبعتي: ${offerText(contents).replaceAll(" · ", "، و")}`.slice(0, 300),
    categoryId: OFFERS_CATEGORY, otherCategories: [],
    image: pictures[0] ?? "", gallery: pictures.slice(1, 6), ...(offer.photo ? {} : { imageFocus: first?.imageFocus }),
    active: false, inquiries: true, saleMode: "detailed", pricingMode: "fixed",
    startingPrice: offer.price, startingPriceUnit: "للعرض كله", approvedPrice: offer.price, sizeless: true,
    color: first?.color ?? "#172039", artwork: first?.artwork ?? "stationery", turnaroundText: "",
    customerChoices: [], priceMatrixGroupIds: [], combinationPrices: [], colors: [], packs: [], listed: false,
    sizeIds: [], paperIds: [], finishingIds: [], sides: [1], quantities: [1], turnaround: [], seededPrice: false,
  } satisfies Partial<Product> as unknown as Product;
}
export const offerProducts = (config: ShopConfig): Product[] => shownOffers(config).map((offer) => offerProduct(config, offer));

/** Everything a customer can open: the offers, then the products. */
export const shownEntries = (config: ShopConfig): Product[] => [...offerProducts(config), ...config.products.filter(isShown)];

/** What one product of an offer costs alone with the same specs, for the
 * owner's comparison. Nothing when a priced choice was left out of the offer
 * or has no price yet. */
export function itemAlone(config: ShopConfig, item: OfferItem): number | null {
  const product = config.products.find((entry) => entry.id === item.productId);
  if (!product || product.saleMode === "quote") return null;
  const groups = resolveCustomerChoices(config, product);
  if (!groups.length || groups.some((group) => !item.specs.some((spec) => spec.groupId === group.id))) return null;
  const auto = product.pricingMode === "auto" ? autoCombinationPrices(config, product) : undefined;
  return combinationPriceFor({
    priceMatrixGroupIds: auto ? auto.matrixGroupIds : product.priceMatrixGroupIds,
    combinationPrices: auto ? auto.entries : product.combinationPrices, customerChoices: groups,
  }, item.specs);
}
