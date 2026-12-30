import { compact, shownValue, type SentEvent } from "../events";
import type { Kind, LabelEvent, TrackEvent } from "../settings";
import { addScript, page, shareScript } from "./script";
import type { Platform } from "./types";

const tagHost = "https://www.googletagmanager.com";

/** Google's own order: every permission is denied first, then the visitor's
 * yes is recorded, and only then a Google script may load. */
function consentFirst(agreed: readonly Kind[]) {
  const w = page() as ReturnType<typeof page> & { dataLayer?: unknown[] };
  if (w.gtag) return;
  const layer = (w.dataLayer as unknown as unknown[] | undefined) ?? [];
  (w as Record<string, unknown>).dataLayer = layer;
  // The Google tag reads the arguments object itself, not an array.
  w.gtag = function () { layer.push(arguments); }; // eslint-disable-line prefer-rest-params
  const say = (yes: readonly Kind[]) => {
    const ads = yes.includes("ads") ? "granted" : "denied";
    return { ad_storage: ads, ad_user_data: ads, ad_personalization: ads, analytics_storage: yes.includes("visits") ? "granted" : "denied" };
  };
  w.gtag("consent", "default", say([]));
  w.gtag("consent", "update", say(agreed));
  w.gtag("js", new Date());
}
/** One Google tag serves Analytics and Ads together. */
function loadTag(ids: string[], agreed: readonly Kind[]) {
  consentFirst(agreed);
  if (!shareScript(`${tagHost}/gtag/js`)) addScript(`${tagHost}/gtag/js?id=${ids[0]}`);
  for (const id of ids) page().gtag("config", id);
}
const items = ({ data }: SentEvent) => (data.items ?? []).map((item) => compact({
  item_id: item.id, item_name: item.name, item_category: item.category, quantity: item.quantity ?? 1,
}));

const ga4Names: Partial<Record<TrackEvent, string>> = {
  view_list: "view_item_list", view_product: "view_item", customize: "select_item_options", search: "search",
  add_to_cart: "add_to_cart", begin_checkout: "begin_checkout", lead: "generate_lead", contact: "contact",
  quote_request: "generate_lead", purchase: "purchase", refund: "refund",
};
const noItems: readonly TrackEvent[] = ["search", "contact", "lead", "quote_request"];
export const ga4: Platform = {
  id: "ga4",
  hosts: {
    script: [tagHost],
    connect: [tagHost, "https://*.google-analytics.com", "https://*.analytics.google.com", "https://*.google.com", "https://*.g.doubleclick.net"],
    img: [tagHost, "https://*.google-analytics.com", "https://*.google.com", "https://*.g.doubleclick.net"],
  },
  // The Google tag counts the first page and every page after it by itself
  // (its standard «browser history» setting), so ours is not added.
  ownPageViews: true,
  mapEvent(event) {
    const { name, data } = event, called = ga4Names[name];
    if (!called) return null;
    // The shop's own reports hold the value either way, marked when nobody
    // approved the price yet.
    const value = shownValue(data, true);
    return { name: called, data: compact({
      currency: value === undefined ? undefined : "EGP", value, price_status: value !== undefined && data.preliminary ? "preliminary" : undefined,
      items: noItems.includes(name) ? undefined : items(event), item_list_name: name === "view_list" ? data.listName : undefined,
      search_term: name === "search" ? data.term : undefined, coupon: data.coupon,
      lead_source: name === "lead" ? "whatsapp" : name === "quote_request" ? "quote_form" : undefined,
      method: name === "contact" ? data.source : undefined,
      transaction_id: data.orderNumber, shipping: data.shipping,
    }) };
  },
  load: loadTag,
  send: (_, mapped, ids) => page().gtag?.("event", mapped.name, { ...mapped.data, send_to: ids }),
};

export const googleAds: Platform = {
  id: "google_ads",
  hosts: {
    script: [tagHost, "https://www.googleadservices.com", "https://www.google.com"],
    connect: [tagHost, "https://www.googleadservices.com", "https://googleads.g.doubleclick.net", "https://pagead2.googlesyndication.com", "https://www.google.com", "https://www.google.com.eg", "https://ad.doubleclick.net"],
    img: [tagHost, "https://www.googleadservices.com", "https://googleads.g.doubleclick.net", "https://pagead2.googlesyndication.com", "https://www.google.com", "https://www.google.com.eg"],
    frame: [tagHost, "https://td.doubleclick.net"],
  },
  ownPageViews: true,
  mapEvent({ name, id, data }, { labels, sendPreliminary }) {
    const label = labels?.[name as LabelEvent];
    if (!label) return null;
    const value = shownValue(data, sendPreliminary);
    return { name: "conversion", data: compact({ label, value, currency: value === undefined ? undefined : "EGP", transaction_id: id }) };
  },
  load: loadTag,
  send: (_, { name, data: { label, ...data } }, ids) => page().gtag?.("event", name, { ...data, send_to: `${ids[0]}/${label}` }),
};

export const gtm: Platform = {
  id: "gtm",
  // What a container loads inside itself still has to be on this list, which
  // is why the platforms above cover the usual ones.
  hosts: { script: [tagHost], connect: [tagHost, "https://www.google.com"], img: [tagHost], frame: [tagHost] },
  mapEvent(event, options) {
    if (event.name === "page_view") return { name: "mt_page_view", data: { event_id: event.id } };
    const mapped = ga4.mapEvent(event, options);
    const value = shownValue(event.data, options.sendPreliminary);
    return { name: `mt_${event.name}`, data: compact({
      event_id: event.id, ...(mapped && { ecommerce: compact({ ...mapped.data, value, currency: value === undefined ? undefined : "EGP" }) }),
      price_status: event.data.preliminary ? "preliminary" : undefined,
    }) };
  },
  load(ids, agreed) {
    consentFirst(agreed);
    (page() as unknown as { dataLayer: unknown[] }).dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
    addScript(`${tagHost}/gtm.js?id=${ids[0]}`);
  },
  send: (_, mapped) => { (page() as unknown as { dataLayer?: unknown[] }).dataLayer?.push({ event: mapped.name, ...mapped.data }); },
};
