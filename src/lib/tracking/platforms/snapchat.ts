import { compact, itemIds, shownValue } from "../events";
import type { TrackEvent } from "../settings";
import { addScript, page } from "./script";
import type { Platform } from "./types";

// Snapchat has no «lead» or «contact» of its own: SIGN_UP is what it offers
// for a customer leaving a request, and the rest use its numbered events.
const names: Partial<Record<TrackEvent, string>> = {
  page_view: "PAGE_VIEW", view_list: "LIST_VIEW", view_product: "VIEW_CONTENT", search: "SEARCH",
  add_to_cart: "ADD_CART", begin_checkout: "START_CHECKOUT", lead: "SIGN_UP", quote_request: "SIGN_UP",
  contact: "CUSTOM_EVENT_1", customize: "CUSTOM_EVENT_2", purchase: "PURCHASE",
};
export const snapchat: Platform = {
  id: "snapchat",
  hosts: { script: ["https://sc-static.net"], connect: ["https://tr.snapchat.com", "https://sc-static.net", "https://tr6.snapchat.com"], img: ["https://tr.snapchat.com"], frame: ["https://tr.snapchat.com"] },
  mapEvent({ name, data }, { sendPreliminary }) {
    const called = names[name];
    if (!called) return null;
    const value = shownValue(data, sendPreliminary);
    return { name: called, data: compact({
      item_ids: itemIds(data), number_items: data.items?.length || undefined, price: value, currency: value === undefined ? undefined : "EGP",
      search_string: data.term, transaction_id: data.orderNumber,
    }) };
  },
  load(ids) {
    const w = page();
    if (!w.snaptr) {
      type Queue = ((...args: unknown[]) => void) & { queue: unknown[]; handleRequest?: (...args: unknown[]) => void };
      const snaptr = ((...args: unknown[]) => {
        if (snaptr.handleRequest) snaptr.handleRequest(...args); else snaptr.queue.push(args);
      }) as Queue;
      snaptr.queue = [];
      w.snaptr = snaptr;
      addScript("https://sc-static.net/scevent.min.js");
    }
    for (const id of ids) w.snaptr("init", id);
  },
  send: (event, mapped) => page().snaptr?.("track", mapped.name, { ...mapped.data, client_dedup_id: event.id }),
};
