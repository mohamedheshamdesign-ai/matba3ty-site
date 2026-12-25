import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
const read = (p: string) =>
  readFileSync(new URL(`../${p}`, import.meta.url), "utf8").replace(/\r\n?/g, "\n");

describe("launch audit F: Supabase migration is idempotent", () => {
  const sql = read("supabase/migrations/202612140001_shop.sql");
  it("creates objects only when missing and never drops data", () => {
    expect(sql).toContain("create table if not exists public.shop_state");
    expect(sql).toContain("create table if not exists public.request_limits");
    expect(sql).toContain("create index if not exists request_limits_expiry");
    expect(sql).toContain("create or replace function public.save_shop_state");
    expect(sql).toContain("create or replace function public.take_rate_limit");
    expect(sql.toLowerCase()).not.toMatch(/\bdrop\s+(table|column)\b|\btruncate\b/);
  });
  it("reconciles missing columns and fails loudly on incompatible shape", () => {
    expect(sql).toContain("add column if not exists");
    expect(sql).toContain("existing schema is incompatible");
  });
});

describe("launch audit leftovers: Mohamed's wording rules", () => {
  it("no preliminary-turnaround wording in storefront sources", () => {
    for (const f of [
      "src/lib/turnaround.ts",
      "src/app/(ar)/policies/page.tsx",
      "src/components/v2/product.tsx",
    ]) {
      expect(read(f)).not.toContain("وقت تنفيذ مبدئي");
      expect(read(f)).not.toContain("مدة مبدئية");
    }
  });
  it("WhatsApp number has no hardcoded fallback outside the settings seed", () => {
    for (const f of [
      "src/app/(ar)/not-found.tsx",
      "src/app/global-not-found.tsx",
    ]) {
      expect(read(f)).not.toContain("DEFAULT_WHATSAPP");
      expect(read(f)).not.toContain("201515775759");
    }
  });
  it("quote card badge says اطلب عرض سعر", () => {
    expect(read("src/lib/discovery.ts")).toContain('"اطلب عرض سعر"');
  });
});
