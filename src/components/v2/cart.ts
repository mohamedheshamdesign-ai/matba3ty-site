import { lineSchema } from "@/lib/schema";
import { isDesignFiles, type DesignFile } from "@/lib/design-files";
import type { ChoiceLine, SelectedChoice } from "../options";

// Cart storage contract: same localStorage key `mt_cart` and same item
// shape as before, so existing visitors keep their cart. WhatsApp is the
// only order action; there is no online payment or cash on delivery.
export type CartItem = ChoiceLine & {
  key: string;
  name: string;
  options: string;
  fileName: string;
  confirmedIn?: string;
  /** Last price the server returned. Always re-quoted before it is shown
   * as current, totalled or sent (see /api/v1/line-prices). */
  price: string;
  // "quote" lines have no confirmed price and must never check out at zero;
  // they are routed to a quote request / WhatsApp instead.
  priceState?: "quote" | "confirmed";
  /** Older carts could repeat one quantity; new lines always use 1. */
  packs?: number;
  baseQuantity?: number;
  basePrice?: string;
  design?: string;
  /** Designs already uploaded for this product. */
  files?: DesignFile[];
};

const CART_KEY = "mt_cart";
const RECOVERY_KEY = "mt_cart_recovery";
export const CART_LIMIT = 20;

const text = (value: unknown) => typeof value === "string";
const optional = (value: unknown, check: (value: unknown) => boolean) =>
  value === undefined || check(value);

export function isCartItem(value: unknown): value is CartItem {
  const item = value as Partial<CartItem> | null;
  return !!item && lineSchema.safeParse(item).success &&
    text(item.key) && !!item.key && text(item.name) && text(item.options) &&
    text(item.fileName) && text(item.price) &&
    optional(item.confirmedIn, text) &&
    optional(item.packs, (packs) => Number.isInteger(packs) && Number(packs) >= 1 && Number(packs) <= 50) &&
    optional(item.baseQuantity, (quantity) => typeof quantity === "number" && quantity > 0) &&
    optional(item.basePrice, text) &&
    optional(item.design, text) &&
    optional(item.files, isDesignFiles) &&
    optional(item.priceState, (state) => state === "quote" || state === "confirmed") &&
    optional(item.selectedChoices, (choices) => Array.isArray(choices) &&
      choices.every((choice: SelectedChoice) => !!choice && text(choice.groupId) && text(choice.valueId)));
}

/** Every readable line, plus how many saved lines could not be read. One
 * damaged line must never hide the rest of the cart. */
export function readCartState(): { items: CartItem[]; damaged: number } {
  let raw: string | null;
  try {
    raw = localStorage.getItem(CART_KEY);
  } catch {
    return { items: [], damaged: 0 };
  }
  if (!raw) return { items: [], damaged: 0 };
  let saved: unknown;
  try {
    saved = JSON.parse(raw);
  } catch {
    return { items: [], damaged: 1 };
  }
  if (!Array.isArray(saved)) return { items: [], damaged: 1 };
  const keys = new Set<string>();
  const items = saved.filter((item): item is CartItem => {
    if (!isCartItem(item) || keys.has(item.key)) return false;
    keys.add(item.key);
    return true;
  }).slice(0, CART_LIMIT);
  return { items, damaged: saved.length - items.length };
}

export const readCart = () => readCartState().items;
const supportsCartLock = () => typeof navigator !== "undefined" && typeof navigator.locks?.request === "function";

// Keep the critical section synchronous. Never wait for a network request under the lock.
export async function updateCart(change: (current: CartItem[]) => CartItem[]) {
  const commit = () => {
    const { items, damaged } = readCartState();
    const next = change(items);
    if (new Set(next.map(item => item.key)).size !== next.length) throw new Error("راجع البنود المكررة في السلة.");
    // Saving drops lines that cannot be read, so keep the original text
    // aside first: support can still recover it from the browser.
    if (damaged) {
      const original = localStorage.getItem(CART_KEY);
      if (original) localStorage.setItem(RECOVERY_KEY, original);
    }
    localStorage.setItem(CART_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event("cart-change"));
    return next;
  };
  // Older browsers retain single-tab editing.
  return supportsCartLock() ? navigator.locks.request(CART_KEY, commit) : commit();
}
