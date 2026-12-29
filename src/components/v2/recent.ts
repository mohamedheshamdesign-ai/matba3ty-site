import { CART_LIMIT, isCartItem, type CartItem } from "./cart";

// What this visitor last prepared for WhatsApp, kept on their own device so
// they can ask for it again without an account. It holds choices only: no
// name, phone, address or uploaded file. Opening WhatsApp is not an order,
// so nothing here says that one was confirmed.
export interface RecentOrder {
  id: string;
  at: string;
  items: CartItem[];
}

const KEY = "mt_recent";
export const RECENT_LIMIT = 5;
/** Tells the team, in the message and the dashboard, to look for the artwork
 * they already have. The customer can change it from «عدّل». */
export const SAME_DESIGN = "نفس تصميم طلبي السابق";

/** The same choices and quantities, whatever their price or date. */
export const sameOrderKey = (items: readonly CartItem[]) =>
  JSON.stringify(items.map((item) => [
    item.productId, item.sizeId, item.paperId, item.sides, item.quantity, item.packs ?? 1,
    item.packId ?? "", item.ink ?? "", [...(item.finishingIds ?? [])].sort(),
    (item.selectedChoices ?? []).map((choice) => `${choice.groupId}:${choice.valueId}`).sort(),
  ].map(String)).sort());

export function withRecent(list: readonly RecentOrder[], items: readonly CartItem[], id: string, at: string): RecentOrder[] {
  if (!items.length) return [...list];
  const kept = items.slice(0, CART_LIMIT).map((item) => {
    const copy = { ...item, fileName: "" };
    delete copy.files;
    delete copy.uploadId;
    delete copy.artworkNote;
    delete copy.confirmedIn;
    return copy;
  });
  const key = sameOrderKey(kept);
  return [{ id, at, items: kept }, ...list.filter((order) => sameOrderKey(order.items) !== key)].slice(0, RECENT_LIMIT);
}

export function readRecent(): RecentOrder[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (!Array.isArray(saved)) return [];
    return saved.filter((order: Partial<RecentOrder> | null): order is RecentOrder =>
      !!order && typeof order.id === "string" && typeof order.at === "string" &&
      !Number.isNaN(Date.parse(order.at)) && Array.isArray(order.items) &&
      order.items.length > 0 && order.items.every(isCartItem)).slice(0, RECENT_LIMIT);
  } catch {
    return [];
  }
}

/** Never blocks WhatsApp: a browser without storage just has no list. */
export function rememberOrder(items: readonly CartItem[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(
      withRecent(readRecent(), items, crypto.randomUUID(), new Date().toISOString())));
    window.dispatchEvent(new Event("recent-change"));
  } catch { /* storage is off or full */ }
}

export function forgetRecent(): void {
  try {
    localStorage.removeItem(KEY);
    window.dispatchEvent(new Event("recent-change"));
  } catch { /* nothing was kept */ }
}
