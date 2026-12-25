import { expect, test } from "vitest";
import { parseAttribution, parseStoredAttribution, resolveAttribution, attributionRef, attributionDetail, cleanReferrer, withAttributionRef, isPublicAnalyticsPathname } from "../src/lib/attribution";
import { buildWhatsAppProductMessage, whatsappProductUrl } from "../src/lib/whatsapp-order";
import { matchesSaleMode, saleModeLabel, startingPriceInfo } from "../src/lib/discovery";
import { productData } from "../src/lib/discoverability";
import { demoConfig } from "../src/lib/seed";
import { publicCatalog } from "../src/lib/pricing";

test("ANL-03 keeps full UTM labels + referrer for the owner, no ad ids, private routes excluded", () => {
  const parsed = parseAttribution("?utm_source=google&utm_medium=cpc&utm_campaign=spring&gclid=SECRET123");
  expect(parsed).toMatchObject({ utm_source: "google", utm_medium: "cpc", utm_campaign: "spring" });
  expect(JSON.stringify(parsed)).not.toContain("SECRET123");
  expect(attributionRef(parsed)).toBe("google/cpc/spring");
  expect(attributionRef(parseAttribution("?gclid=SECRET123&fbclid=ALSOSECRET"))).toBeUndefined();
  const full = parseAttribution("?utm_source=google&utm_medium=cpc&utm_campaign=spring&utm_term=cards&utm_content=hero&gclid=SECRET123&fbclid=ALSOSECRET", new Date(), "https://example.com/landing?gclid=SECRET123", "https://www.matba3ty.store");
  expect(full).toMatchObject({ utm_term: "cards", utm_content: "hero", referrer: "https://example.com/landing" });
  expect(JSON.stringify(full)).not.toContain("SECRET123");
  expect(JSON.stringify(full)).not.toContain("ALSOSECRET");
  expect(attributionDetail(full)).toBe("utm_source=google · utm_medium=cpc · utm_campaign=spring · utm_term=cards · utm_content=hero");
  expect(cleanReferrer("https://www.matba3ty.store/products/x", "https://www.matba3ty.store")).toBeUndefined();
  expect(cleanReferrer("not a url")).toBeUndefined();
  // First-touch referrer survives later navigation; stored UTM survives a
  // referrer-only landing.
  const landed = parseAttribution("", new Date("2026-12-20T00:00:00Z"), "https://example.com/from");
  expect(resolveAttribution("?utm_source=google", JSON.stringify(landed)))
    .toMatchObject({ utm_source: "google", referrer: "https://example.com/from" });
  expect(resolveAttribution("", JSON.stringify(full), new Date(), "https://other.example/x"))
    .toMatchObject({ utm_campaign: "spring", referrer: "https://example.com/landing" });
  expect(parseAttribution("?utm_campaign=123456789ABCDEF")).toBeNull();
  expect(parseAttribution("?utm_campaign=01234567-89ab-cdef-0123-456789abcdef")).toBeNull();
  const prior = parseAttribution("?utm_source=google&utm_medium=cpc&utm_campaign=spring", new Date("2026-12-20T00:00:00Z"));
  expect(parseStoredAttribution(JSON.stringify(prior))).toEqual(prior);
  expect(resolveAttribution("", JSON.stringify(prior))).toEqual(prior);
  expect(resolveAttribution("?utm_campaign=summer", JSON.stringify(prior)))
    .toMatchObject({ utm_campaign: "summer" });
  expect(resolveAttribution("", "not-json")).toBeNull();
  expect(isPublicAnalyticsPathname("/")).toBe(true);
  for (const path of ["/admin", "/admin/login", "/api/v1/auth", "/track", "/orders/MT-PRIVATE"]) {
    expect(isPublicAnalyticsPathname(path)).toBe(false);
  }
  expect(parseAttribution("?page=2")).toBeNull();
  expect(withAttributionRef("طلب", "google/cpc")).toBe("طلب\nالمصدر: google/cpc");
  expect(withAttributionRef("طلب", undefined)).toBe("طلب");
});

test("UX-01 WhatsApp product message carries product, choices, quantity, preliminary price, source", () => {
  const message = buildWhatsAppProductMessage({
    productName: "كروت شخصية",
    options: "الكمية: 100 قطعة · الطباعة: وش واحد",
    quantity: 100,
    price: 150,
    preliminary: true,
    sourceRef: "google/cpc/spring",
  });
  expect(message).toContain("*كروت شخصية*");
  expect(message).toContain("• الطباعة: وش واحد");
  // quantity appears exactly once
  expect(message.match(/100 قطعة/g)).toHaveLength(1);
  expect(message).toContain("*الإجمالي المبدئي قبل الشحن:* 150 جنيه");
  expect(message).toContain("المصدر: google/cpc/spring");
  const url = whatsappProductUrl("201515775759", { productName: "كروت", price: null });
  expect(url.startsWith("https://wa.me/201515775759?text=")).toBe(true);
  expect(decodeURIComponent(url.split("?text=")[1])).toContain("محتاج تأكيد على واتساب");
});

test("UX-04/VIS-01 two mode labels and correct filter bucketing", () => {
  const items = [
    { id: "a", saleMode: "detailed" },
    { id: "b", saleMode: "detailed" },
    { id: "c", saleMode: "quote" },
  ];
  expect(saleModeLabel(items[0])).toBe("سعر حسب المواصفات");
  expect(saleModeLabel(items[2])).toBe("اطلب عرض سعر");
  expect(items.filter((i) => matchesSaleMode(i, "detailed")).map((i) => i.id)).toEqual(["a", "b"]);
  expect(items.filter((i) => matchesSaleMode(i, "quote")).map((i) => i.id)).toEqual(["c"]);
  expect(items.filter((i) => matchesSaleMode(i, "all"))).toHaveLength(3);
});

test("CMP-07 starting price always carries quantity/unit basis", () => {
  const detailed = startingPriceInfo({
    saleMode: "detailed",
    combinationPrices: [
      { selections: [{ groupId: "sides", valueId: "one-side" }, { groupId: "quantity", valueId: "qty-100" }], price: "150" },
      { selections: [{ groupId: "sides", valueId: "two-sides" }, { groupId: "quantity", valueId: "qty-100" }], price: "180" },
    ],
    customerChoices: [
      { id: "sides", name: "الطباعة", values: [{ id: "one-side", label: "وش واحد" }, { id: "two-sides", label: "وش وضهر" }] },
      { id: "quantity", name: "الكمية", values: [{ id: "qty-100", label: "100 قطعة", quantity: 100 }] },
    ],
  });
  expect(detailed).toMatchObject({ price: 150, basis: "لأصغر اختيار: 100 قطعة · وش واحد", quantity: 100, perPiece: 1.5 });

  const rollUp = startingPriceInfo({
    saleMode: "quote", startingPrice: "1250", startingPriceUnit: "للوحدة 80×200 سم",
  });
  expect(rollUp).toEqual({ price: 1250, basis: "للوحدة 80×200 سم" });

  expect(startingPriceInfo({ saleMode: "quote", startingPrice: "85" }))
    .toEqual({ price: 85, basis: "للوحدة" });
  expect(startingPriceInfo({ saleMode: "detailed", combinationPrices: [] })).toBeNull();
});

test("BIZ-01 structured data omits offers until prices are verified", () => {
  const item = publicCatalog(demoConfig).products[0];
  item.slug = "stickers";
  item.startingPrice = "150";
  item.startingPriceUnit = "لـ100 قطعة";
  const unverified = JSON.parse(productData(item, item.description).__html)["@graph"][0];
  expect(unverified).not.toHaveProperty("offers");
  const verified = JSON.parse(
    productData(item, item.description, false, undefined, true).__html,
  )["@graph"][0];
  expect(verified.offers).toMatchObject({ priceCurrency: "EGP", price: 150 });
  expect(verified.offers).not.toHaveProperty("availability");
});
