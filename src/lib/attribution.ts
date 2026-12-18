// Attribution capture for the WhatsApp close (ANL-03): persist UTM / click
// ids from the landing URL so the source can travel into the WhatsApp
// message and quote/order notes. Pure helpers are unit-tested; the storage
// wrappers are browser-only and fail silently.

export interface Attribution {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_term?: string;
  utm_content?: string;
  gclid?: string;
  fbclid?: string;
  capturedAt: string;
}

const KEYS = [
  "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content",
  "gclid", "fbclid",
] as const;

const clean = (value: string | null) =>
  value?.trim().slice(0, 120).replace(/[^\w\-./ ]/g, "") || undefined;

export function parseAttribution(search: string, now = new Date()): Attribution | null {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const found: Record<string, string> = {};
  for (const key of KEYS) {
    const value = clean(params.get(key));
    if (value) found[key] = value;
  }
  if (!Object.keys(found).length) return null;
  return { ...found, capturedAt: now.toISOString() } as Attribution;
}

/** Short human-readable source code for WhatsApp messages, e.g.
 * "google/cpc/spring-sale" or "gclid". Never exposes the full click id. */
export function attributionRef(attribution: Attribution | null | undefined): string | undefined {
  if (!attribution) return undefined;
  const parts = [attribution.utm_source, attribution.utm_medium, attribution.utm_campaign]
    .filter(Boolean) as string[];
  if (parts.length) return parts.join("/");
  if (attribution.gclid) return "google-ads";
  if (attribution.fbclid) return "meta-ads";
  return undefined;
}

export function withAttributionRef(text: string, ref: string | undefined): string {
  return ref ? `${text}\nالمصدر: ${ref}` : text;
}

const STORAGE_KEY = "mt_attribution";

export function captureAttribution(): void {
  try {
    const parsed = parseAttribution(window.location.search);
    if (parsed) localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // Storage may be unavailable; attribution is best-effort only.
  }
}

export function storedAttributionRef(): string | undefined {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return undefined;
    return attributionRef(JSON.parse(raw) as Attribution);
  } catch {
    return undefined;
  }
}
