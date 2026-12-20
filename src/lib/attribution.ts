// Campaign/source context for the owner's WhatsApp follow-up: UTM labels and
// the external referrer that brought the customer, kept for the current tab
// session and copied into the dashboard lead record at click time. Raw
// advertising click identifiers (gclid/fbclid) are never retained.

export interface Attribution {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_term?: string;
  utm_content?: string;
  /** External page that sent the customer here (origin + path, no query). */
  referrer?: string;
  capturedAt: string;
}

const KEYS = [
  "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content",
] as const;

const clean = (value: string | null) =>
  value?.trim().slice(0, 120).replace(/[^\w\-./ ]/g, "") || undefined;

/** Keep only origin + path of an external referrer; drop its query string
 * (which can carry click ids) and ignore same-site navigation. */
export function cleanReferrer(
  referrer: string | null | undefined,
  ownOrigin?: string,
): string | undefined {
  if (!referrer) return undefined;
  try {
    const url = new URL(referrer);
    if (ownOrigin && url.origin === ownOrigin) return undefined;
    if (!/^https?:$/.test(url.protocol)) return undefined;
    return `${url.origin}${url.pathname}`.slice(0, 200);
  } catch {
    return undefined;
  }
}

export function parseAttribution(
  search: string,
  now = new Date(),
  referrer?: string,
  ownOrigin?: string,
): Attribution | null {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const found: Record<string, string> = {};
  for (const key of KEYS) {
    const value = clean(params.get(key));
    // Long opaque-looking tags are usually IDs, not useful campaign labels.
    if (value && !/^(?:[a-z0-9]{14,}|[a-f0-9-]{24,})$/i.test(value)) found[key] = value;
  }
  const cleanRef = cleanReferrer(referrer, ownOrigin);
  if (cleanRef) found.referrer = cleanRef;
  if (!Object.keys(found).length) return null;
  return { ...found, capturedAt: now.toISOString() } as Attribution;
}

export function parseStoredAttribution(raw: string | null): Attribution | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object") return null;
    const record = value as Record<string, unknown>;
    if (typeof record.capturedAt !== "string" || !Number.isFinite(Date.parse(record.capturedAt))) {
      return null;
    }
    const params = new URLSearchParams();
    for (const key of KEYS) {
      if (typeof record[key] === "string") params.set(key, record[key] as string);
    }
    return parseAttribution(
      params.toString(),
      new Date(record.capturedAt),
      typeof record.referrer === "string" ? record.referrer : undefined,
    );
  } catch {
    return null;
  }
}

export function resolveAttribution(
  search: string,
  stored: string | null,
  now = new Date(),
  referrer?: string,
  ownOrigin?: string,
): Attribution | null {
  const fresh = parseAttribution(search, now, referrer, ownOrigin);
  const prior = parseStoredAttribution(stored);
  if (!fresh) return prior;
  if (!prior) return fresh;
  // First touch wins for the referrer; a fresh UTM set replaces the old one,
  // and a referrer-only landing never wipes stored campaign labels.
  const freshHasUtm = KEYS.some((key) => fresh[key]);
  return {
    ...(freshHasUtm ? fresh : prior),
    referrer: prior.referrer ?? fresh.referrer,
    capturedAt: freshHasUtm ? fresh.capturedAt : prior.capturedAt,
  };
}

/** Short human-readable source code for WhatsApp messages, e.g.
 * "google/cpc/spring-sale". Never exposes a click id. */
export function attributionRef(attribution: Attribution | null | undefined): string | undefined {
  if (!attribution) return undefined;
  const parts = [attribution.utm_source, attribution.utm_medium, attribution.utm_campaign]
    .filter(Boolean) as string[];
  return parts.length ? parts.join("/") : undefined;
}

/** Full source detail for the owner's dashboard record: every UTM label. */
export function attributionDetail(
  attribution: Attribution | null | undefined,
): string | undefined {
  if (!attribution) return undefined;
  const parts = KEYS
    .filter((key) => attribution[key])
    .map((key) => `${key}=${attribution[key]}`);
  return parts.length ? parts.join(" · ") : undefined;
}

export function withAttributionRef(text: string, ref: string | undefined): string {
  return ref ? `${text}\nالمصدر: ${ref}` : text;
}

const STORAGE_KEY = "mt_attribution";

export function clearLegacyAttribution(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage may be unavailable.
  }
}

export function captureAttribution(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
    const resolved = resolveAttribution(
      window.location.search,
      sessionStorage.getItem(STORAGE_KEY),
      new Date(),
      document.referrer,
      window.location.origin,
    );
    if (resolved) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(resolved));
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage may be unavailable; attribution is best-effort only.
  }
}

function storedAttribution(captureOnDemand = false): Attribution | null {
  try {
    // Capture on demand only at click time: a click can happen on a page
    // where the analytics component never ran (checkout, tracking), and the
    // landing UTM/referrer must still reach the owner's record. Render-time
    // reads never capture, so admin/tracking/checkout stay measurement-free
    // until the customer actually clicks through to WhatsApp.
    if (captureOnDemand) captureAttribution();
    return parseStoredAttribution(sessionStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

export function storedAttributionRef(): string | undefined {
  return attributionRef(storedAttribution());
}

/** Everything the dashboard lead needs about where the customer came from. */
export function storedAttributionForLead(): {
  source?: string;
  referrer?: string;
} {
  const attribution = storedAttribution(true);
  return {
    source: attributionDetail(attribution),
    referrer: attribution?.referrer,
  };
}

export function isPublicAnalyticsPathname(pathname: string): boolean {
  return !/^\/(?:admin|api|auth|setup|track|account|checkout|orders)(?:\/|$)/i.test(pathname);
}
