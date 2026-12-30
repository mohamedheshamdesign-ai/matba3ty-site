import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { GuidePicture, hasGuidePicture } from "@/components/guide-picture";
import { LandingAdvice } from "@/components/landing-advice";
import { defaultCategories, sectors } from "@/lib/categories";
import { indexedSector, publicPaths, sitemapEntries } from "@/lib/discoverability";
import type { Listing } from "@/lib/discovery";
import { findGuide, guides } from "@/lib/guides";
import { approvedRange, categoryLandings, landingFor, sectorLandings } from "@/lib/landing-pages";
import { demoConfig } from "@/lib/seed";

const all = Object.entries({ ...categoryLandings, ...sectorLandings });

test("every category says something of its own, with guides that exist", () => {
  expect(Object.keys(categoryLandings).sort()).toEqual(defaultCategories.map((category) => category.id).sort());
  for (const id of Object.keys(sectorLandings)) expect(sectors.some((sector) => sector.id === id), id).toBe(true);
  for (const [id, landing] of all) {
    expect(landing.choose.length, id).toBeGreaterThanOrEqual(3);
    expect(landing.faqs.length, id).toBeGreaterThanOrEqual(3);
    expect(landing.guides.length, id).toBeGreaterThanOrEqual(2);
    for (const slug of landing.guides) expect(findGuide(slug), slug).toBeDefined();
  }
  const texts = all.flatMap(([, landing]) => [landing.heading, landing.intro, ...landing.choose.map((point) => point.text), ...landing.faqs.map((item) => item.answer)]);
  expect(new Set(texts).size).toBe(texts.length);
  expect(landingFor("made-up")).toBeUndefined();
  expect(landingFor("toString")).toBeUndefined();
});
test("the advice never states a price, a time or a promise", () => {
  expect(JSON.stringify(all)).not.toMatch(/جنيه|ج\.م|\d+\s*(ساعة|يوم|أيام)|أرخص|أفضل|ضمان|مجان|مبدئي/);
});
test("only approved prices make the range, and each one says what it buys", () => {
  const product = (id: string, price: string, approved: boolean, unit = "لعدد 100 قطعة", more = {}) =>
    ({ id, slug: id, name: id, startingPrice: price, startingPriceUnit: unit, priceApproved: approved, combinationPrices: [], packs: [], ...more }) as unknown as Listing;
  const page = (products: Listing[]) => renderToStaticMarkup(createElement(LandingAdvice, { landing: categoryLandings.cards, range: approvedRange(products) }));
  expect(approvedRange([product("a", "50", false)])).toBeUndefined();
  expect(approvedRange([product("a", "50", false), product("b", "1200", true)])).toEqual({ low: { name: "b", price: 1200, amount: "100 قطعة" } });
  const html = page([product("b", "1200", true), product("c", "120", true, "للمتر")]);
  expect(html).toContain("c <strong>120 جنيه</strong> (للمتر)");
  expect(html).toContain("b <strong>1,200 جنيه</strong> (100 قطعة)");
  expect(page([product("a", "50", false)])).not.toContain("جنيه");
  // A price for guidance on something sold by quotation is not an approved one,
  // and a slug is never looked up on the object itself.
  expect(approvedRange([product("flyers", "99", false, undefined, { saleMode: "quote" })])).toBeUndefined();
  expect(approvedRange([product("constructor", "99", false)])).toBeUndefined();
});
test("search engines get the kinds of business with their own words, and no other filter", () => {
  const ids = [...new Set(sectors.flatMap((sector) => sector.productIds))];
  const paths = publicPaths({ ...demoConfig, products: ids.map((id) => ({ ...demoConfig.products[0], id, slug: id, active: true })) });
  for (const id of ["companies", "restaurants", "medical", "exhibitions"]) expect(paths).toContain(`/products?sector=${id}`);
  // The same products as a category, so the category keeps the result.
  for (const id of ["design-sector", "promotional-sector"]) expect(paths).not.toContain(`/products?sector=${id}`);
  expect(indexedSector("medical", [{ id: "appointment" }])).toBe(false);
});
test("the sitemap pairs a page with its other language only when both exist", () => {
  const config = structuredClone(demoConfig);
  config.products[0].englishName = "Cards"; config.products[0].englishDescription = "Fictional";
  config.products[1].englishName = ""; config.products[1].englishDescription = "";
  const base = "https://example.invalid", entries = sitemapEntries(config, base);
  const of = (path: string) => entries.find((entry) => entry.url === base + path);
  const known = new Set(entries.map((entry) => entry.url));
  const pair = { "ar-EG": `${base}/products/${config.products[0].slug}`, "en-EG": `${base}/en/products/${config.products[0].slug}` };
  expect(of(`/products/${config.products[0].slug}`)?.alternates?.languages).toMatchObject(pair);
  expect(of(`/en/products/${config.products[0].slug}`)?.alternates?.languages).toMatchObject(pair);
  expect(of(`/products/${config.products[1].slug}`)?.alternates).toBeUndefined();
  expect(of("/en/guide")?.alternates?.languages).toEqual({ "ar-EG": `${base}/guide`, "en-EG": `${base}/en/guide`, "x-default": `${base}/guide` });
  expect(of("/policies")?.alternates).toBeUndefined();
  for (const entry of entries) for (const url of Object.values(entry.alternates?.languages ?? {})) expect(known, url).toContain(url);
});
test("every guide has a picture that says what it shows", () => {
  for (const guide of guides) {
    expect(hasGuidePicture(guide.slug), guide.slug).toBe(true);
    const html = renderToStaticMarkup(createElement(GuidePicture, { slug: guide.slug }));
    expect(html).toMatch(/role="img" aria-label="[^"]{20,}"|alt="[^"]{10,}"/);
    expect(html).toContain("<figcaption>");
  }
});
