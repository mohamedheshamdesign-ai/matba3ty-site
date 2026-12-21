import { lineSchema } from "@/lib/schema";
import type { ChoiceLine, SelectedChoice } from "../options";

// Cart storage contract (unchanged in the v2 rebuild): same localStorage
// key `mt_cart` and same item shape, so existing visitors keep their cart.
// The cart is a secondary multi-product path; WhatsApp stays the primary
// order action and there is no online payment or cash on delivery.
export type CartItem = ChoiceLine & {
  key: string;
  name: string;
  options: string;
  fileName: string;
  confirmedIn?: string;
  price: string;
  // "quote" lines have no confirmed price and must never check out at zero;
  // they are routed to a quote request / WhatsApp instead.
  priceState?: "quote" | "confirmed";
  // Pack scaling for the WhatsApp cart: quantity/price are always
  // baseQuantity/basePrice × packs, so editing packs never invents a
  // per-piece price the owner did not set.
  packs?: number;
  baseQuantity?: number;
  basePrice?: string;
  design?: string;
};

export function cartSnapshot(): CartItem[] | null {
  try {
    const items = JSON.parse(localStorage.getItem("mt_cart") ?? "[]");
    if (!Array.isArray(items) || items.length > 20 || !items.every(i =>
      lineSchema.safeParse(i).success && typeof i.key === "string" && i.key &&
      typeof i.name === "string" && typeof i.options === "string" &&
      typeof i.fileName === "string" && typeof i.price === "string" &&
      (i.confirmedIn === undefined || typeof i.confirmedIn === "string") &&
      (i.packs === undefined || (Number.isInteger(i.packs) && i.packs >= 1 && i.packs <= 50)) &&
      (i.baseQuantity === undefined || (typeof i.baseQuantity === "number" && i.baseQuantity > 0)) &&
      (i.basePrice === undefined || typeof i.basePrice === "string") &&
      (i.design === undefined || typeof i.design === "string") &&
      (i.priceState === undefined || i.priceState === "quote" || i.priceState === "confirmed") &&
      (i.selectedChoices === undefined || (Array.isArray(i.selectedChoices) &&
        i.selectedChoices.every((c: unknown) => !!c && typeof c === "object" &&
          typeof (c as SelectedChoice).groupId === "string" &&
          typeof (c as SelectedChoice).valueId === "string")))
    ) || new Set(items.map(i => i.key)).size !== items.length) return null;
    return items;
  } catch {
    return null;
  }
}
export const readCart = () => cartSnapshot() ?? [];
export const supportsCartLock = () => typeof navigator !== "undefined" && typeof navigator.locks?.request === "function";

// Keep the critical section synchronous. Never wait for a network request under the lock.
export async function updateCart(change: (current: CartItem[]) => CartItem[]) {
  const commit = () => {
    const current = cartSnapshot();
    if (!current) throw new Error("تعذّر قراءة السلة المحفوظة. راجع السلة الأول.");
    const next = change(current);
    if (new Set(next.map(item => item.key)).size !== next.length) throw new Error("راجع البنود المكررة في السلة.");
    localStorage.setItem("mt_cart", JSON.stringify(next));
    window.dispatchEvent(new Event("cart-change"));
    return next;
  };
  // Older browsers retain single-tab editing, with a warning at checkout.
  return supportsCartLock() ? navigator.locks.request("mt_cart", commit) : commit();
}
