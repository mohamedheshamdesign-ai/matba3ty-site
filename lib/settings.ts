import { all, run } from "@/lib/db";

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

export function normalizeWhatsAppNumber(value: string): string {
  return value.replace(/[^\d]/g, "");
}

export function buildWhatsAppUrl(message: string): string {
  const number = normalizeWhatsAppNumber(getSetting("whatsapp"));
  if (!number) return "";
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}
