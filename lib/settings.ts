import { all, run } from "@/lib/db";
import { toCents } from "@/lib/money";

export type SiteSettings = Record<string, string>;

export function getSettings(): SiteSettings {
  const rows = all<{ key: string; value: string }>(
    "SELECT key, value FROM settings",
  );
  return Object.fromEntries(rows.map((row) => [row.key, row.value]));
}

export function getSetting(key: string): string {
  return getSettings()[key] ?? "";
}

export function setSettings(values: Record<string, string>): void {
  for (const [key, value] of Object.entries(values)) {
    run(
      `INSERT INTO settings (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      key,
      value,
    );
  }
}

export function getCurrency(): string {
  return getSetting("currency") || "EGP";
}

export function isDepositEnabled(): boolean {
  return getSetting("depositEnabled") === "true";
}

export function getDepositPercent(): number {
  const value = Number(getSetting("depositPercent"));
  return Number.isFinite(value) && value > 0 && value <= 100 ? value : 0;
}

export type ShippingMode = "quote" | "flat";

export type ShippingEstimate = {
  mode: ShippingMode;
  /** Shipping amount in piastres. Zero when shipping is quoted after review. */
  cents: number;
  /** True when the subtotal reached the configured free-shipping threshold. */
  freeByThreshold: boolean;
  /** Cents needed for free shipping, or null when no threshold is set. */
  thresholdCents: number | null;
  /** True when the final shipping amount is confirmed after review. */
  quote: boolean;
};

function safeCents(value: string, { allowZero }: { allowZero: boolean }): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const cents = toCents(trimmed);
    if (!Number.isFinite(cents)) return null;
    if (allowZero ? cents < 0 : cents <= 0) return null;
    return cents;
  } catch {
    return null;
  }
}

/**
 * Single source of truth for how shipping is presented and charged.
 *
 * Keep this pure so the cart, checkout, and order creation always agree.
 */
export function estimateShippingFromSettings(
  settings: SiteSettings,
  subtotalCents: number,
): ShippingEstimate {
  const mode: ShippingMode =
    settings.shippingMode === "flat" ? "flat" : "quote";
  if (mode === "quote") {
    return {
      mode,
      cents: 0,
      freeByThreshold: false,
      thresholdCents: null,
      quote: true,
    };
  }

  const thresholdCents = safeCents(settings.freeShippingFrom || "", {
    allowZero: false,
  });
  const freeByThreshold =
    thresholdCents !== null && subtotalCents >= thresholdCents;
  const flatCents = safeCents(settings.shippingFlat || "0", {
    allowZero: true,
  });

  return {
    mode,
    cents: freeByThreshold ? 0 : flatCents ?? 0,
    freeByThreshold,
    thresholdCents,
    quote: false,
  };
}

export function getShippingEstimate(subtotalCents: number): ShippingEstimate {
  return estimateShippingFromSettings(getSettings(), subtotalCents);
}

/**
 * Normalizes a stored WhatsApp number for wa.me links.
 * Egyptian numbers are commonly typed as 01xxxxxxxxx; wa.me requires the
 * international format (20 + number without the leading 0). Accepts input
 * already in international format (with +, 00, or 20 prefix) and a bare
 * digits-only value. Returns "" when nothing plausible remains.
 */
export function normalizeWhatsAppNumber(value: string): string {
  const digits = value.replace(/[^\d]/g, "");
  if (!digits) return "";
  if (digits.startsWith("00")) return digits.slice(2);
  if (digits.startsWith("0")) return `20${digits.slice(1)}`;
  return digits;
}

export function buildWhatsAppUrl(message: string): string {
  const number = normalizeWhatsAppNumber(getSetting("whatsapp"));
  if (!number) return "";
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}
