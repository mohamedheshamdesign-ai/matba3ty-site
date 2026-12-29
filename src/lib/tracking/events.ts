import type { TrackEvent } from "./settings";

// One internal event with one shape. Each platform's file turns it into that
// platform's own words, and nothing else in the shop knows those words.

export interface TrackItem {
  /** The product id, the same one the product feeds use. */
  id: string;
  name?: string;
  category?: string;
  quantity?: number;
}
export interface TrackData {
  items?: TrackItem[];
  /** Egyptian pounds, as the server priced it. */
  value?: number;
  preliminary?: boolean;
  /** What was typed in the shop's search. */
  term?: string;
  listName?: string;
  /** Where on the site it happened: cart, product, floating… */
  source?: string;
  coupon?: string;
  orderNumber?: string;
  shipping?: number;
}
export interface SentEvent {
  name: TrackEvent;
  /** The same on the browser's copy and the server's copy of one moment. */
  id: string;
  data: TrackData;
}

/** A search for a phone number or an address is a person's detail, not a
 * search: it is never passed on. */
export function safeTerm(text: string | undefined): string | undefined {
  const term = text?.trim().slice(0, 80);
  if (!term || /@/.test(term) || /[\d٠-٩][\d٠-٩\s\-+().]{5,}/.test(term) || /\b(?:MT|Q|W)-[A-Z0-9]+/i.test(term)) return;
  return term;
}

/** The value a platform may see. An unapproved price is held back unless the
 * owner chose to send it. */
export const shownValue = (data: TrackData, sendPreliminary: boolean): number | undefined =>
  data.value && data.value > 0 && (sendPreliminary || !data.preliminary) ? Math.round(data.value * 100) / 100 : undefined;

export const itemIds = (data: TrackData) => (data.items ?? []).map((item) => item.id);

/** Fields without a value are left out, never sent empty. */
export function compact<T extends Record<string, unknown>>(fields: T): Record<string, unknown> {
  return Object.fromEntries(Object.entries(fields).filter(([, value]) =>
    value !== undefined && value !== "" && !(Array.isArray(value) && !value.length)));
}
