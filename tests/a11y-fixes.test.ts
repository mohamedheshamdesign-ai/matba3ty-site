import { expect, test } from "vitest";
import { readFileSync } from "node:fs";
import { startingPriceInfo } from "../src/lib/discovery";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
// V2 rebuild: storefront + product configurator, one design-system CSS.
const store = read("src/components/v2/storefront.tsx") + read("src/components/v2/product.tsx");
const css = (read("src/app/v2.css") + read("src/app/shop.css") + read("src/app/admin.css")).replace(/\r\n/g, "\n");
const globals = css;

test("1: Arabic root layout is ar/rtl, English root layout is en/ltr", () => {
  expect(read("src/app/(ar)/layout.tsx")).toContain('<RootDocument lang="ar" dir="rtl">');
  expect(read("src/app/(en)/layout.tsx")).toContain('<RootDocument lang="en" dir="ltr">');
  const doc = read("src/components/root-document.tsx");
  expect(doc).toContain('<html lang={lang} dir={dir}');
});

test("2: visible focus ring on all interactive elements, no bare outline removal", () => {
  expect(css).toContain(":focus-visible { outline: 3px solid #00788d; outline-offset: 2px;");
  expect(css).toContain(".product-card:focus-within");
  expect(css).not.toContain('h1[tabindex="-1"]:focus, h2[tabindex="-1"]:focus { outline: none; }');
  // The one outline:none left is the stretched card link, whose ring is
  // drawn on the card via :focus-within (asserted above).
  const removals = css.match(/outline: none/g) ?? [];
  // The second one only turns the card ring off while nothing inside it
  // shows a keyboard focus ring.
  expect(removals).toHaveLength(2);
  expect(css).toContain(".product-card:not(:has(:focus-visible)) { outline: none; }");
  expect(css).toContain(".product-card-link:focus-visible { outline: none; }");
});

test("3: 48px touch targets for wordmark, search input, nav, category cards", () => {
  expect(css).toMatch(/\n\.wordmark \{[^}]*min-height: 48px/);
  expect(css).toMatch(/\.catalog-search input[^{]*\{[^}]*min-height: (4[89]|5\d)px/);
  expect(css).toMatch(/\.category-card \{[^}]*min-height: 48px/);
});

test("4: product card link is named by product name, details via aria-describedby", () => {
  expect(store).toContain('<article className="product-card"');
  expect(store).toContain('className="product-card-link"');
  expect(store).toContain("aria-describedby={priceId}");
  // Owner round: card is image + name + one price line + one badge.
  expect(store).not.toContain("product-cta");
  expect(store).not.toContain("preliminary-note");
  expect(store).not.toContain("card-desc");
  expect(store).not.toContain('<Link className="product-card"');
});

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const f = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test("5: changed colour pairs meet WCAG AA", () => {
  expect(contrast("#46546e", "#ffffff")).toBeGreaterThanOrEqual(4.5); // category description, 7.63
  expect(contrast("#ffffff", "#0e7a3e")).toBeGreaterThanOrEqual(4.5); // floating WhatsApp, 5.42
  expect(contrast("#7d889e", "#f0f3fa")).toBeGreaterThanOrEqual(3); // category tab border, 3.26
  expect(contrast("#00788d", "#ffffff")).toBeGreaterThanOrEqual(3); // focus ring, 5.16
  expect(contrast("#ffffff", "#172039")).toBeGreaterThanOrEqual(3); // focus on dark chrome
  expect(contrast("#7a8699", "#ffffff")).toBeGreaterThanOrEqual(3); // form field border
  // Lemon highlight: navy text on it only.
  expect(contrast("#172039", "#ffe45c")).toBeGreaterThanOrEqual(7);
  expect(globals).not.toContain("#128c4a");
});

test("6: search has an explicit submit button with an accessible name", () => {
  expect(store).toContain('<button type="submit" aria-label={en ? "Search" : "بحث"}>');
  expect(store).toContain('role="search"');
  expect(store).toContain('action="/products"');
});

test("7: floating WhatsApp is for wide screens only, exact accessible names", () => {
  expect(store).toContain('"تواصل معنا عبر واتساب"');
  expect(store).toContain('"Contact us on WhatsApp"');
  expect(store).not.toContain('aria-label="كلمنا على واتساب"');
  expect(css).toContain("inset-inline-end: 24px; bottom: 24px;");
  // Phones have the bottom tab bar instead, so nothing covers the content.
  expect(css).toContain("  .floating-whatsapp { display: none !important; }");
});

test("8: price basis reads plain 100 قطعة, stored tatweel units normalised", () => {
  const detailed = startingPriceInfo({
    saleMode: "detailed",
    combinationPrices: [
      { selections: [{ groupId: "quantity", valueId: "qty-100" }], price: "150" },
    ],
    customerChoices: [
      { id: "quantity", name: "الكمية", values: [{ id: "qty-100", label: "100 قطعة", quantity: 100 }] },
    ],
  });
  expect(detailed?.basis).toBe("لأصغر اختيار: 100 قطعة");
  expect(detailed?.basis).not.toContain("لـ");
  const stored = startingPriceInfo({
    saleMode: "quote", startingPrice: "150", startingPriceUnit: "لـ100 قطعة",
  });
  expect(stored?.basis).toBe("لعدد 100 قطعة");
  expect(store).not.toContain("لـ${orderQuantity}");
  expect(read("src/app/llms.txt/route.ts")).toContain('replace(/لـ(?=\\d)/g, "لعدد ")');
});

test("9: categories fit one glance on phones, product grid 2/3/4", () => {
  expect(css).toContain(".category-cards { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr));");
  expect(css).toContain(".product-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr));");
  expect(css).toMatch(/min-width: 720px\) \{ \.product-grid \{ grid-template-columns: repeat\(3/);
  expect(css).toMatch(/min-width: 1100px\) \{ \.product-grid \{ grid-template-columns: repeat\(4/);
});
