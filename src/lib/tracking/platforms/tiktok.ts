import { compact, shownValue } from "../events";
import type { TrackEvent } from "../settings";
import { addScript, page } from "./script";
import type { Platform } from "./types";

const names: Partial<Record<TrackEvent, string>> = {
  page_view: "Pageview", view_product: "ViewContent", customize: "CustomizeProduct", search: "Search",
  add_to_cart: "AddToCart", begin_checkout: "InitiateCheckout", lead: "Lead", contact: "Contact",
  quote_request: "Lead", purchase: "Purchase",
};
const methods = ["page", "track", "identify", "instances", "debug", "on", "off", "once", "ready", "alias", "group", "enableCookie", "disableCookie", "holdConsent", "revokeConsent", "grantConsent"];
type Queue = unknown[] & Record<string, unknown>;

export const tiktok: Platform = {
  id: "tiktok",
  hosts: { script: ["https://analytics.tiktok.com"], connect: ["https://analytics.tiktok.com", "https://*.tiktokw.us", "https://*.tiktok.com"], img: ["https://analytics.tiktok.com"] },
  mapEvent({ name, data }, { sendPreliminary }) {
    const called = names[name];
    if (!called) return null;
    const value = shownValue(data, sendPreliminary);
    return { name: called, data: name === "page_view" ? {} : compact({
      contents: (data.items ?? []).map((item) => compact({ content_id: item.id, content_type: "product", content_name: item.name, quantity: item.quantity ?? 1 })),
      value, currency: value === undefined ? undefined : "EGP", search_string: data.term, order_id: data.orderNumber,
    }) };
  },
  load(ids) {
    const w = page() as unknown as { ttq?: Queue; TiktokAnalyticsObject?: string };
    if (w.ttq) return;
    const holder = () => {
      const queue = [] as unknown as Queue;
      for (const method of methods) queue[method] = (...args: unknown[]) => { queue.push([method, ...args]); };
      return queue;
    };
    const ttq = holder(), instances: Record<string, Queue> = {}, url = "https://analytics.tiktok.com/i18n/pixel/events.js";
    w.TiktokAnalyticsObject = "ttq";
    Object.assign(ttq, { _i: instances, _t: {}, _o: {}, instance: (id: string) => instances[id] ?? holder() });
    w.ttq = ttq;
    for (const id of ids) {
      instances[id] = Object.assign(holder(), { _u: url });
      (ttq._t as Record<string, number>)[id] = Date.now();
      // Pages are counted by track(): its own watcher would add each one again.
      (ttq._o as Record<string, object>)[id] = { historyObserver: false };
      addScript(`${url}?sdkid=${id}&lib=ttq`);
    }
  },
  send(event, mapped) {
    const ttq = (page() as unknown as { ttq?: Record<string, (...args: unknown[]) => void> }).ttq;
    if (event.name === "page_view") ttq?.page();
    else ttq?.track(mapped.name, mapped.data, { event_id: event.id });
  },
};
