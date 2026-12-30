import { compact, itemIds, shownValue } from "../events";
import type { TrackEvent } from "../settings";
import { addScript, page } from "./script";
import type { Platform } from "./types";

// Browser only. Clarity records how pages are used, with every typed field
// hidden; the rest are for shops that advertise there.

export const clarity: Platform = {
  id: "clarity",
  hosts: { script: ["https://*.clarity.ms"], connect: ["https://*.clarity.ms", "https://c.bing.com"], img: ["https://*.clarity.ms", "https://c.bing.com"] },
  ownPageViews: true,
  mapEvent: ({ name }) => name === "lead" || name === "quote_request" || name === "add_to_cart" ? { name, data: {} } : null,
  load(ids, agreed) {
    const w = page();
    if (w.clarity) return;
    type Queue = ((...args: unknown[]) => void) & { q?: unknown[] };
    const clarityQueue = ((...args: unknown[]) => { (clarityQueue.q ??= []).push(args); }) as Queue;
    w.clarity = clarityQueue;
    w.clarity("consentv2", { ad_Storage: agreed.includes("ads") ? "granted" : "denied", analytics_Storage: "granted" });
    addScript(`https://www.clarity.ms/tag/${ids[0]}`);
  },
  send: (_, mapped) => page().clarity?.("event", mapped.name),
};

const pinterestNames: Partial<Record<TrackEvent, string>> = {
  page_view: "pagevisit", view_list: "viewcategory", search: "search", add_to_cart: "addtocart", lead: "lead", quote_request: "lead",
};
export const pinterest: Platform = {
  id: "pinterest",
  hosts: { script: ["https://s.pinimg.com", "https://ct.pinterest.com"], connect: ["https://ct.pinterest.com"], img: ["https://ct.pinterest.com"], frame: ["https://ct.pinterest.com"] },
  mapEvent({ name, id, data }, { sendPreliminary }) {
    const called = pinterestNames[name];
    const value = shownValue(data, sendPreliminary);
    return called ? { name: called, data: compact({
      event_id: id, search_query: data.term, value, currency: value === undefined ? undefined : "EGP",
      line_items: itemIds(data).map((product_id) => ({ product_id })),
    }) } : null;
  },
  load(ids) {
    const w = page();
    if (w.pintrk) return;
    const pintrk = Object.assign((...args: unknown[]) => { pintrk.queue.push(args); }, { queue: [] as unknown[], version: "3.0" });
    w.pintrk = pintrk;
    addScript("https://s.pinimg.com/ct/core.js");
    w.pintrk("load", ids[0]);
  },
  send: (_, mapped) => page().pintrk?.("track", mapped.name, mapped.data),
};

export const linkedin: Platform = {
  id: "linkedin",
  hosts: { script: ["https://snap.licdn.com"], connect: ["https://px.ads.linkedin.com", "https://*.linkedin.com"], img: ["https://px.ads.linkedin.com", "https://*.linkedin.com"] },
  // Its conversions are defined by page address inside LinkedIn itself.
  ownPageViews: true,
  mapEvent: () => null,
  load(ids) {
    const w = page() as unknown as Record<string, unknown>;
    if (w._linkedin_partner_id) return;
    w._linkedin_partner_id = ids[0];
    w._linkedin_data_partner_ids = [ids[0]];
    addScript("https://snap.licdn.com/li.lms-analytics/insight.min.js");
  },
  send: () => undefined,
};

export const x: Platform = {
  id: "x",
  hosts: { script: ["https://static.ads-twitter.com"], connect: ["https://*.ads-twitter.com", "https://*.twitter.com", "https://t.co"], img: ["https://t.co", "https://*.twitter.com", "https://*.ads-twitter.com"] },
  // Page views only: its other events need codes made one by one inside X.
  ownPageViews: true,
  mapEvent: () => null,
  load(ids) {
    const w = page();
    if (w.twq) return;
    type Queue = ((...args: unknown[]) => void) & { exe?: (...args: unknown[]) => void; version: string; queue: unknown[] };
    const twq = ((...args: unknown[]) => { if (twq.exe) twq.exe(...args); else twq.queue.push(args); }) as Queue;
    twq.version = "1.1";
    twq.queue = [];
    w.twq = twq;
    addScript("https://static.ads-twitter.com/uwt.js");
    w.twq("config", ids[0]);
  },
  send: () => undefined,
};

const microsoftNames: Partial<Record<TrackEvent, string>> = {
  add_to_cart: "add_to_cart", begin_checkout: "begin_checkout", lead: "submit_lead_form", quote_request: "submit_lead_form", contact: "contact",
};
export const microsoft: Platform = {
  id: "microsoft",
  hosts: { script: ["https://bat.bing.com"], connect: ["https://bat.bing.com", "https://bat.bing.net"], img: ["https://bat.bing.com", "https://bat.bing.net"] },
  mapEvent({ name, data }, { sendPreliminary }) {
    if (name === "page_view") return { name: "page_view", data: {} };
    const called = microsoftNames[name], value = shownValue(data, sendPreliminary);
    return called ? { name: called, data: compact({ revenue_value: value, currency: value === undefined ? undefined : "EGP" }) } : null;
  },
  load(ids) {
    const w = page() as unknown as { uetq?: unknown[]; UET?: new (options: object) => { push: (...args: unknown[]) => void } };
    if (w.uetq) return;
    w.uetq = [];
    addScript("https://bat.bing.com/bat.js", () => {
      if (!w.UET) return;
      const waiting = w.uetq;
      const tag = new w.UET({ ti: ids[0], enableAutoSpaTracking: false, q: waiting });
      (w as Record<string, unknown>).uetq = tag;
    });
  },
  send(event, mapped) {
    const queue = (page() as unknown as { uetq?: { push: (...args: unknown[]) => void } }).uetq;
    if (event.name === "page_view") queue?.push("pageLoad");
    else queue?.push("event", mapped.name, mapped.data);
  },
};
