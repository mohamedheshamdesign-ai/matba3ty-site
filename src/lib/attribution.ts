// Minimal campaign context for an optional WhatsApp handoff. Keep it only for
// the current tab session; do not retain raw advertising click identifiers.

export interface Attribution {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  capturedAt: string;
}

const KEYS = ["utm_source", "utm_medium", "utm_campaign"] as const;

const clean = (value: string | null) =>
  value?.trim().slice(0, 120).replace(/[^\w\-./ ]/g, "") || undefined;

export function parseAttribution(search: string, now = new Date()): Attribution | null {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const found: Record<string, string> = {};
  for (const key of KEYS) {
    const value = clean(params.get(key));
    // Long opaque-looking tags are usually IDs, not useful campaign labels.
    if (value && !/^(?:[a-z0-9]{14,}|[a-f0-9-]{24,})$/i.test(value)) found[key] = value;
  }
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
    return parseAttribution(params.toString(), new Date(record.capturedAt));
  } catch {
    return null;
  }
}

export function resolveAttribution(
  search: string,
  stored: string | null,
  now = new Date(),
): Attribution | null {
  return parseAttribution(search, now) ?? parseStoredAttribution(stored);
}

/** Short human-readable source code for WhatsApp messages, e.g.
 * "google/cpc/spring-sale" or "gclid". Never exposes the full click id. */
export function attributionRef(attribution: Attribution | null | undefined): string | undefined {
  if (!attribution) return undefined;
  const parts = [attribution.utm_source, attribution.utm_medium, attribution.utm_campaign]
    .filter(Boolean) as string[];
  return parts.length ? parts.join("/") : undefined;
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
    );
    if (resolved) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(resolved));
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage may be unavailable; attribution is best-effort only.
  }
}

export function storedAttributionRef(): string | undefined {
  try {
    return attributionRef(parseStoredAttribution(sessionStorage.getItem(STORAGE_KEY)));
  } catch {
    return undefined;
  }
}

export function isPublicAnalyticsPathname(pathname: string): boolean {
  return !/^\/(?:admin|api|auth|setup|track|account|checkout|orders)(?:\/|$)/i.test(pathname);
}
