import { compact, itemIds, shownValue } from "../events";
import type { TrackEvent } from "../settings";
import { addScript, page } from "./script";
import type { Platform } from "./types";

const names: Partial<Record<TrackEvent, string>> = {
  page_view: "PageView", view_product: "ViewContent", customize: "CustomizeProduct", search: "Search",
  add_to_cart: "AddToCart", begin_checkout: "InitiateCheckout", lead: "Lead", contact: "Contact",
  quote_request: "Lead", purchase: "Purchase",
};

export const meta: Platform = {
  id: "meta",
  hosts: { script: ["https://connect.facebook.net"], connect: ["https://www.facebook.com", "https://connect.facebook.net"], img: ["https://www.facebook.com"] },
  mapEvent({ name, data }, { sendPreliminary }) {
    const called = names[name];
    if (!called) return null;
    if (name === "page_view" || name === "contact" || name === "customize") return { name: called, data: {} };
    const ids = itemIds(data), value = shownValue(data, sendPreliminary);
    return { name: called, data: compact({
      content_ids: ids, content_type: ids.length ? "product" : undefined,
      contents: (data.items ?? []).map((item) => ({ id: item.id, quantity: item.quantity ?? 1 })),
      content_category: name === "quote_request" ? "quote" : undefined,
      num_items: name === "begin_checkout" || name === "purchase" ? data.items?.length : undefined,
      search_string: data.term, value, currency: value === undefined ? undefined : "EGP",
      order_id: data.orderNumber,
    }) };
  },
  load(ids) {
    const w = page();
    if (!w.fbq) {
      type Queue = ((...args: unknown[]) => void) & Record<string, unknown> & { queue: unknown[] };
      const fbq = function (...args: unknown[]) {
        if (typeof fbq.callMethod === "function") (fbq.callMethod as (...rest: unknown[]) => void)(...args);
        else fbq.queue.push(args);
      } as Queue;
      Object.assign(fbq, { push: fbq, loaded: true, version: "2.0", queue: [],
        // Pages are counted by track() alone, so one page is one PageView.
        disablePushState: true });
      w.fbq = fbq;
      w._fbq = fbq;
      addScript("https://connect.facebook.net/en_US/fbevents.js");
    }
    for (const id of ids) {
      // No automatic reading of buttons and form fields.
      w.fbq("set", "autoConfig", false, id);
      w.fbq("init", id);
    }
  },
  send: (event, mapped) => page().fbq?.("track", mapped.name, mapped.data, { eventID: event.id }),
};
