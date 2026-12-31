import type { ShopConfig } from "./schema";

// Season offers: one name, several products with their specs, one price for
// all of it. This file is safe and small enough for the browser; working out
// the products behind an offer is in offer-products.ts.

export type Offer = ShopConfig["offers"][number];
export type OfferItem = Offer["items"][number];

const PREFIX = "offer-";
export const newOfferId = () => `${PREFIX}${crypto.randomUUID().slice(0, 8)}`;
/** An offer goes through the cart and the message under its own id. */
export const isOfferId = (id: string | undefined) => !!id?.startsWith(PREFIX);

/** What still keeps an offer away from customers; nothing when it is ready. */
export function offerMissing(offer: Pick<Offer, "name" | "items" | "price">): string {
  if (!offer.name) return "اكتب الاسم";
  if (!offer.items.length) return "ضيف منتجات";
  return Number(offer.price) > 0 ? "" : "اكتب السعر";
}

/** One product inside an offer, in the words the customer reads. */
export interface OfferContent {
  name: string;
  slug?: string;
  image?: string;
  specs: { name: string; label: string; quantity?: true }[];
  note?: string;
}

/** «1000 قطعة، نوع الورق: كوشيه 300 جرام»: the quantity first, then the rest. */
export const contentSpecs = ({ specs, note }: OfferContent) =>
  [...specs.filter((spec) => spec.quantity).map((spec) => spec.label),
    ...specs.filter((spec) => !spec.quantity).map((spec) => `${spec.name}: ${spec.label}`), note ?? ""].filter(Boolean).join("، ");

/** The whole offer as the cart, the message and the order record write it: one
 * part for each product. The same product twice is numbered, because the
 * message prints one value for each name. */
export function offerText(contents: OfferContent[]): string {
  return contents.map((item, index) => {
    const same = contents.filter((other) => other.name === item.name).length > 1;
    const name = same ? `${item.name} (${contents.slice(0, index + 1).filter((other) => other.name === item.name).length})` : item.name;
    return [name, contentSpecs(item)].filter(Boolean).join(": ").replace(/\s*·\s*/g, " - ");
  }).join(" · ");
}
