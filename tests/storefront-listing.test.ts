import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { cleanProductionState } from "../src/lib/production-initialization";
import { publicCatalog } from "../src/lib/pricing";
import {
  homeSlice,
  listingPage,
  listingQueryParams,
  parseListingQuery,
  shellCatalog,
  turnaroundDays,
} from "../src/lib/listing";
import { catalogFilter } from "../src/lib/discovery";
import { CONTENT_LAST_MODIFIED } from "../src/lib/discoverability";
import { fixImageAlt } from "../src/lib/display-text";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const catalog = publicCatalog(cleanProductionState().config);
const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value));

describe("I-1/I-3: server-sliced listing payload budget", () => {
  it("home ships shell + slice only, far under the old full-catalog payload", () => {
    // Before (2026-12-23): listingCatalog(catalog) serialized 299,005
    // bytes of JSON for the seeded 147-item catalog into home/products.
    const payload = bytes(shellCatalog(catalog)) + bytes(homeSlice(catalog));
    expect(payload).toBeLessThan(40_000);
    const slice = homeSlice(catalog);
    expect(slice.total).toBe(147);
    expect(slice.featured.length).toBeLessThanOrEqual(8);
    expect(slice.heroPieces.length).toBeLessThanOrEqual(3);
    expect(shellCatalog(catalog).products).toEqual([]);
    expect(shellCatalog(catalog).inquiries).toEqual([]);
    expect(shellCatalog(catalog).categories.length).toBeGreaterThan(0);
  });

  it("/products ships the first 24 cards; fetch-more pages the rest", () => {
    const first = listingPage(catalog, {});
    expect(first.total).toBe(147);
    expect(first.items).toHaveLength(24);
    expect(bytes(shellCatalog(catalog)) + bytes(first)).toBeLessThan(40_000);
    const second = listingPage(catalog, { offset: 24 });
    expect(second.items).toHaveLength(24);
    const ids = new Set([...first.items, ...second.items].map((item) => item.id));
    expect(ids.size).toBe(48);
    const last = listingPage(catalog, { offset: 144 });
    expect(last.items).toHaveLength(3);
  });

  it("cards carry only the card contract (image/title/price/turnaround)", () => {
    const card = listingPage(catalog, {}).items[0];
    expect(Object.keys(card).sort()).toEqual(
      [
        "artwork", "categoryId", "color", "id", "image", "imageAlt", "instant", "name",
        "otherCategories", "price", "quantities", "saleMode", "secondImage", "slug",
        "turnaround", "turnaroundDays",
      ].filter((key) => key in card).sort(),
    );
    expect(card).not.toHaveProperty("customerChoices");
    expect(card).not.toHaveProperty("description");
    expect(card).not.toHaveProperty("combinationPrices");
    const average =
      bytes(listingPage(catalog, {}).items) / 24;
    expect(average).toBeLessThan(700);
  });

  it("pages pass shell + slice/initial, never the full catalog", () => {
    for (const page of [
      "src/app/(ar)/page.tsx",
      "src/app/(ar)/products/page.tsx",
      "src/app/(ar)/categories/[id]/page.tsx",
    ]) {
      const source = read(page);
      expect(source).toContain("shellCatalog(catalog)");
      expect(source).not.toContain("listingCatalog");
    }
    expect(read("src/app/(ar)/page.tsx")).toContain("homeSlice(catalog)");
    expect(read("src/app/(ar)/products/page.tsx")).toContain("listingPage(catalog");
    // Category ISR behaviour is unchanged.
    expect(read("src/app/(ar)/categories/[id]/page.tsx")).toContain("export const revalidate = 60");
  });
});

describe("I-4: search synonyms and Arabic normalization", () => {
  const find = (q: string) => listingPage(catalog, { q, limit: 48 }).items.map((i) => i.id);
  it("customer vocabulary finds catalog vocabulary", () => {
    expect(find("بروشور")).toContain("printing-brochures");
    expect(find("فلاير")).toContain("flyers");
    expect(find("ستيكر")).toContain("printing-stickers");
    expect(find("استيكر")).toContain("printing-stickers");
    expect(find("بطاقات")).toContain("business-cards");
    expect(find("شنط")).toContain("printing-paper-bags");
    expect(find("أكياس")).toContain("printing-paper-bags");
    expect(find("مج")).toContain("printed-mugs");
    expect(find("كوب")).toContain("printed-mugs");
    expect(find("رولاب")).toContain("printing-roll-up");
    expect(find("رول أب")).toContain("printing-roll-up");
    expect(find("قائمة طعام")).toContain("printing-menus");
    expect(find("منيو")).toContain("printing-menus");
  });

  it("folds hamza, ة/ه, ى/ي and Arabic-Indic digits", () => {
    expect(find("اكياس")).toContain("printing-paper-bags");
    expect(find("علبه")).toContain("printing-boxes");
    const cards = [...catalog.products, ...catalog.inquiries].find(
      (item) => item.id === "business-cards",
    )!;
    expect(catalogFilter("كروت ٥٠٠")(cards)).toBe(true);
    expect(catalogFilter("كروت 500")(cards)).toBe(true);
  });

  it("name matches rank before description/category matches", () => {
    expect(find("مج")[0]).toBe("printed-mugs");
    expect(find("فلاير")[0]).toBe("flyers");
  });
});

describe("I-5: listing filters over the full set", () => {
  it("sector, turnaround and quantity bands filter server-side", () => {
    const restaurants = listingPage(catalog, { sector: "restaurants", limit: 48 });
    expect(restaurants.total).toBeGreaterThan(0);
    expect(restaurants.items.map((i) => i.id)).toContain("printing-menus");

    const fast = listingPage(catalog, { maxDays: 2, limit: 48 });
    expect(fast.total).toBeGreaterThan(0);
    expect(fast.items.every((i) => (i.turnaroundDays ?? 99) <= 2)).toBe(true);
    expect(fast.items.map((i) => i.id)).toContain("business-cards");

    const small = listingPage(catalog, { quantity: "small", limit: 48 });
    expect(small.total).toBeGreaterThan(0);
    expect(small.items.every((i) => Math.min(...i.quantities) <= 50)).toBe(true);
    const large = listingPage(catalog, { quantity: "large", limit: 48 });
    expect(large.total).toBeGreaterThan(0);
    expect(large.items.every((i) => Math.max(...i.quantities) >= 500)).toBe(true);
  });

  it("no «الأكثر طلبًا» sort exists", () => {
    const storefront = read("src/components/v2/storefront.tsx");
    expect(storefront).not.toContain("الأكثر طلبًا");
    expect(storefront).toContain("حسب شغلك");
    expect(storefront).toContain("وقت التنفيذ");
    expect(storefront).toContain("كميات صغيرة متاحة");
  });

  it("parses and clamps listing params", () => {
    const parsed = parseListingQuery(
      new URLSearchParams("q=كروت&sector=nope&mode=quote&sort=price-asc&days=3&quantity=small&offset=-5"),
    );
    expect(parsed).toMatchObject({
      q: "كروت", sector: undefined, mode: "quote", sort: "price-asc",
      maxDays: 3, quantity: "small", offset: 0,
    });
    expect(listingQueryParams({ q: "كروت", mode: "all", sort: "default" }).toString())
      .toBe("q=%D9%83%D8%B1%D9%88%D8%AA");
  });

  it("turnaroundDays reads ranges and ignores open-ended text", () => {
    expect(turnaroundDays("24–48 ساعة")).toBe(2);
    expect(turnaroundDays("2–3 أيام عمل")).toBe(3);
    expect(turnaroundDays("5–7 أيام عمل")).toBe(7);
    expect(turnaroundDays("يُؤكد على واتساب حسب الشغل")).toBeUndefined();
  });
});

describe("I-2/I-6/I-24: head, quote picker, alt and sitemap", () => {
  it("root document uses metadata manifest + hoisted font preloads, no raw head", () => {
    const doc = read("src/components/root-document.tsx");
    expect(doc).not.toContain("<head>");
    expect(doc).toContain('manifest: "/manifest.webmanifest"');
    expect(doc).toContain("<FontPreloads />");
    const preloads = read("src/components/font-preloads.tsx");
    expect(preloads).toContain('href="/fonts/arabic-bold.woff2"');
    expect(preloads).toContain('href="/fonts/arabic-regular.woff2"');
    expect(preloads).toContain('rel="preload"');
    // Numbers and English letters are the same family, not a system font.
    const css = read("src/app/v2.css");
    for (const file of ["latin-bold", "latin-regular"]) {
      expect(preloads).toContain(`href="/fonts/${file}.woff2"`);
      expect(css).toContain(`url("/fonts/${file}.woff2")`);
    }
    expect(css).toContain('font-family: "IBM Plex Sans Arabic", "Segoe UI"');
  });

  it("quote form uses a searchable grouped picker, not the huge select", () => {
    const quote = read("src/components/quote-request.tsx");
    expect(quote).toContain("function ProductPicker");
    expect(quote).toContain('role="combobox"');
    expect(quote).toContain("quote-picker-group");
    expect(quote).toContain("طلب مخصص أو محتاج مساعدة");
    expect(quote).not.toContain('<select\n                            name="product"');
    // Multi-item, own size, upload and summary stay.
    expect(quote).toContain("أضف مطبوع تاني");
    expect(quote).toContain("مقاس خاص بالسنتيمتر");
    expect(quote).toContain("ملخص اللي اخترته");
  });

  it("alt text has no templated quality claim and cover fallback is Arabic", () => {
    expect(fixImageAlt("علب مطبوعة بجودة عالية من مطبعتي في مصر"))
      .toBe("علب مطبوعة من مطبعتي في مصر");
    const storefront = read("src/components/v2/storefront.tsx");
    expect(storefront).toContain("`صورة ${product.name} من مطبعتي`");
    for (const file of ["src/lib/vistaprint-catalog.ts", "src/lib/product-image.ts"])
      expect(read(file)).not.toContain("بجودة عالية من مطبعتي");
    expect(read("src/lib/vistaprint-catalog.ts"))
      .not.toContain("السعر مبدئي يُأكد على واتساب");
  });

  it("sitemap lastmod reflects the 2026-12-30 content change", () => {
    expect(CONTENT_LAST_MODIFIED.toISOString()).toBe("2026-12-30T00:00:00.000Z");
  });
});
