import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  anchorBase,
  isApprovedBaseLine,
  priceIsPreliminary,
} from "../src/lib/approved-prices";
import { homeFaqSchema, visibleHomeFaq } from "../src/lib/home-faq";
import { publicPaths, sitemapEntries } from "../src/lib/discoverability";
import { shellCatalog, type PublicCatalog } from "../src/lib/pricing";
import { cartTiersFor, canStepCartTier, stepCartTier } from "../src/lib/cart-tiers";
import { turnaroundFor, turnaroundLabel } from "../src/lib/turnaround";
import {
  buildWhatsAppCartMessage,
  buildWhatsAppProductMessage,
} from "../src/lib/whatsapp-order";
import { demoConfig } from "../src/lib/seed";

const read = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

describe("approved bases shared by cart and single-product WhatsApp", () => {
  it("only the exact default line from product data is approved", () => {
    const cards = anchorBase({ slug: "business-cards", startingPrice: "200", startingPriceUnit: "100 قطعة" });
    const flyers = anchorBase({ slug: "printing-flyers", startingPrice: "310", startingPriceUnit: "100 قطعة" });
    expect(cards).toEqual({ price: 200, quantity: 100, unitLabel: "100 كارت" });
    expect(flyers?.price).toBe(310);
    expect(isApprovedBaseLine("business-cards", 100, 200, cards)).toBe(true);
    expect(isApprovedBaseLine("printing-flyers", 100, 310, flyers)).toBe(true);
    expect(isApprovedBaseLine("printing-flyers", 100, 250, flyers)).toBe(false);
    expect(isApprovedBaseLine("business-cards", 200, 280, cards)).toBe(false);
    expect(isApprovedBaseLine("business-cards", 100, 275, cards)).toBe(false);
    expect(isApprovedBaseLine("stickers", 100, 200, cards)).toBe(false);
    expect(anchorBase({ slug: "stickers", startingPrice: "200", startingPriceUnit: "100 قطعة" })).toBeNull();
  });

  it("approved line carries no preliminary label; larger tier does", () => {
    const approved = buildWhatsAppProductMessage({
      productName: "كروت شخصية",
      quantity: 100,
      price: 200,
      preliminary: priceIsPreliminary({
        pricesVerified: false, slug: "business-cards", quantity: 100, price: 200, base: anchorBase({ slug: "business-cards", startingPrice: "200", startingPriceUnit: "100 قطعة" }),
      }),
    });
    expect(approved).toContain("*الإجمالي قبل الشحن:* 200 جنيه");
    expect(approved).not.toContain("المبدئي");

    const larger = buildWhatsAppProductMessage({
      productName: "كروت شخصية",
      quantity: 200,
      price: 280,
      preliminary: priceIsPreliminary({
        pricesVerified: false, slug: "business-cards", quantity: 200, price: 280,
      }),
    });
    expect(larger).toContain("*الإجمالي المبدئي قبل الشحن:* 280 جنيه");

    const cart = buildWhatsAppCartMessage({
      preliminary: priceIsPreliminary({
        pricesVerified: false, slug: "flyers", quantity: 100, price: 250, base: anchorBase({ slug: "flyers", startingPrice: "250", startingPriceUnit: "100 قطعة" }),
      }),
      lines: [{ productName: "فلايرات وبروشور", quantity: 100, price: 250 }],
    });
    expect(cart).toContain("*الإجمالي قبل الشحن:* 250 جنيه");
    expect(cart).not.toContain("المبدئي");
  });
});

describe("home FAQ schema comes from the visible FAQ array", () => {
  it("default schema matches exactly what the home page renders", () => {
    const schema = homeFaqSchema(undefined);
    expect(schema.mainEntity.map((q) => q.name)).toEqual(
      visibleHomeFaq(undefined).map((item) => item.question),
    );
    const anchored = homeFaqSchema(undefined, {
      cards: { price: 200, quantity: 100, unitLabel: "100 كارت" },
      flyers: { price: 310, quantity: 100, unitLabel: "100 فلاير" },
    });
    expect(JSON.stringify(anchored)).toContain("200 جنيه للمية");
    expect(JSON.stringify(anchored)).toContain("310 جنيه للمية");
    expect(JSON.stringify(schema)).toContain("24–48 ساعة");
  });

  it("owner FAQ replaces the default in both places", () => {
    const owner = [{ question: "سؤال المالك؟", answer: "جواب المالك." }];
    expect(visibleHomeFaq(owner)).toEqual(owner);
    expect(homeFaqSchema(owner).mainEntity[0].name).toBe("سؤال المالك؟");
    expect(read("src/components/v2/storefront.tsx")).toContain(
      "visibleHomeFaq(content?.faq, {",
    );
    expect(read("src/app/(ar)/page.tsx")).toContain(
      "homeFaqSchema(catalog.settings.home?.faq, anchorBases(",
    );
  });
});

describe("llms and sitemap approved wording", () => {
  it("llms states approved bases exact and the rest preliminary", () => {
    const llms = read("src/app/llms.txt/route.ts");
    expect(llms).toContain("anchorBase(p)");
    expect(llms).not.toContain("250 جنيه لعدد 100 فلاير");
    expect(llms).toContain("باقي الأسعار الظاهرة مبدئية");
  });

  it("/products is in public paths and the sitemap", () => {
    expect(publicPaths(demoConfig)).toContain("/products");
    const urls = sitemapEntries(demoConfig, "https://www.matba3ty.store").map(
      (entry) => entry.url,
    );
    expect(urls).toContain("https://www.matba3ty.store/products");
  });
});

describe("shell catalog payload", () => {
  it("keeps the cheapest combination, not the first", () => {
    const catalog = {
      products: [{
        slug: "x", description: "d", shortDescription: "s", details: {},
        gallery: ["a"], video: {}, customerChoices: [{ id: "g" }],
        combinationPrices: [
          { selections: [], price: "500" },
          { selections: [], price: "200" },
          { selections: [], price: "350" },
        ],
      }],
      inquiries: [],
    } as unknown as PublicCatalog;
    const shell = shellCatalog(catalog);
    expect(shell.products[0].combinationPrices).toEqual([
      { selections: [], price: "200" },
    ]);
    expect(shell.products[0].customerChoices).toEqual([]);
    expect(JSON.stringify(shell).length).toBeLessThan(
      JSON.stringify(catalog).length,
    );
  });
});

describe("cart quantity steps through real tiers", () => {
  const catalog = {
    products: [{
      id: "business-cards", slug: "business-cards", saleMode: "detailed",
      priceMatrixGroupIds: ["sides", "quantity"],
      customerChoices: [
        { id: "sides", name: "الطباعة", values: [
          { id: "one", label: "وش واحد", priceDelta: "0", sides: 1 },
          { id: "two", label: "وش وضهر", priceDelta: "0", sides: 2 },
        ]},
        { id: "quantity", name: "الكمية", values: [
          { id: "q100", label: "100 قطعة", priceDelta: "0", quantity: 100 },
          { id: "q200", label: "200 قطعة", priceDelta: "0", quantity: 200 },
          { id: "q500", label: "500 قطعة", priceDelta: "0", quantity: 500 },
        ]},
        { id: "protection", name: "الحماية", values: [
          { id: "none", label: "من غير حماية", priceDelta: "0" },
          { id: "matte", label: "مطفي", priceDelta: "75" },
        ]},
      ],
      combinationPrices: [
        { selections: [{ groupId: "sides", valueId: "one" }, { groupId: "quantity", valueId: "q100" }], price: "200" },
        { selections: [{ groupId: "sides", valueId: "one" }, { groupId: "quantity", valueId: "q200" }], price: "280" },
        { selections: [{ groupId: "sides", valueId: "one" }, { groupId: "quantity", valueId: "q500" }], price: "450" },
        { selections: [{ groupId: "sides", valueId: "two" }, { groupId: "quantity", valueId: "q100" }], price: "240" },
      ],
    }],
    inquiries: [],
  } as unknown as PublicCatalog;
  const tiers = cartTiersFor(catalog, ["business-cards"])[0];
  const line = {
    quantity: 100, price: "275",
    options: "الطباعة: وش واحد · الكمية: 100 قطعة · الحماية: مطفي",
    selectedChoices: [
      { groupId: "sides", valueId: "one" },
      { groupId: "quantity", valueId: "q100" },
      { groupId: "protection", valueId: "matte" },
    ],
  };

  it("100 -> 200 re-prices to the 200 tier plus the same add-on", () => {
    const stepped = stepCartTier(line, tiers, 1);
    expect(stepped).toMatchObject({ quantity: 200, price: "355" }); // 280 + 75
    expect(stepped?.options).toContain("الكمية: 200 قطعة");
    expect(stepped?.selectedChoices).toContainEqual(
      { groupId: "quantity", valueId: "q200" },
    );
  });

  it("steps down and stops honestly at both ends", () => {
    expect(canStepCartTier(line, tiers, -1)).toBe(false);
    const top = { ...line, quantity: 500, price: "525" };
    expect(canStepCartTier(top, tiers, 1)).toBe(false);
    expect(stepCartTier(top, tiers, -1)).toMatchObject({
      quantity: 200, price: "355",
    });
  });
});

describe("flyer turnaround wording", () => {
  it("confirms on WhatsApp without repeating the phrase", () => {
    const label = turnaroundLabel(
      turnaroundFor({ categoryId: "flyers-brochures", slug: "flyers" }),
    );
    expect(label).toContain("يُؤكد على واتساب حسب الشغل");
    expect(label.match(/يُؤكد على واتساب/g)).toHaveLength(1);
    // Mohamed 2026-12-25: turnaround only on the card, not in policies.
    const policies = read("src/app/(ar)/policies/page.tsx");
    expect(policies).not.toContain("وقت التنفيذ");
    expect(policies).not.toContain("مبدئي");
  });
});

describe("dashboard launch fixes", () => {
  it("choice groups are table-first with search and a full-page editor", () => {
    const editor = read("src/components/customer-choices-editor.tsx");
    expect(editor).toContain("بحث في مجموعات الاختيارات");
    expect(editor).toContain("admin-table");
    expect(editor).toContain("{attached} منتج");
    expect(editor).toContain("<EditPage");
    expect(editor).not.toContain("AdminModal");
    expect(editor).toContain("confirmDeactivate");
    expect(editor).toContain("المجموعة مربوطة بـ${attached} منتج");
  });

  it("products render 24 at a time with show-more", () => {
    const manager = read("src/components/product-manager.tsx");
    expect(manager).toContain("useState(24)");
    expect(manager).toContain("results.slice(0, visibleCount)");
    expect(manager).toContain("اعرض منتجات أكتر");
  });

  it("price centre: one magenta primary, approved bases معتمد, no blank prev", () => {
    const center = read("src/components/price-center.tsx");
    expect(center).toContain("isApprovedSlug(currentItem.slug)");
    expect(center).toContain("سعر أساسي معتمد");
    expect(center).not.toContain('verified ? "button secondary" : "button"');
    expect(center).toContain("{index > 0 && (");
    // The review «تمام، اللي بعده» is the only primary in the centre.
    expect(center.match(/className="button"/g)).toHaveLength(1);
  });

  it("settings hide manual transfer and group sections", () => {
    const editor = read("src/components/admin-editor.tsx");
    expect(editor).toContain(
      'name === "transferEnabled" || name === "transferInstructions") return null',
    );
    expect(editor).toContain("settings-groups");
    expect(editor).toContain("الطلب والتأكيد على واتساب بس");
  });

  it("dashboard says أكد على واتساب, DESIGN.md points at v2.css", () => {
    expect(read("src/components/admin.tsx")).not.toContain("اطلب على واتساب");
    expect(read("src/components/work-queue.tsx")).not.toContain("اطلب على واتساب");
    expect(read("DESIGN.md")).toContain("src/app/v2.css");
    expect(read("DESIGN.md")).not.toContain("admin.css");
  });

  it("home collapses readiness/reports and demotes jump search", () => {
    const queue = read("src/components/work-queue.tsx");
    expect(queue).toContain("readiness-details");
    expect(queue).toContain("home-details home-reports");
    const admin = read("src/components/admin.tsx");
    expect(admin).toContain("admin-jump-details");
    expect(admin).toContain("admin-demoted-notice");
  });

  it("tables contract: 3-dot row menu, full-page edit, no popout editors", () => {
    const menu = read("src/components/row-menu.tsx");
    expect(menu).toContain("MoreVertical");
    expect(menu).toContain('aria-haspopup="menu"');
    expect(menu).toContain("EditPage");
    for (const file of [
      "src/components/admin.tsx",
      "src/components/product-manager.tsx",
      "src/components/customer-choices-editor.tsx",
    ]) {
      const source = read(file);
      expect(source).not.toContain("AdminModal");
      expect(source).toContain("RowMenu");
      expect(source).toContain("admin-table");
    }
  });

  it("storefront small text floor and delta wrap in CSS", () => {
    const css = read("src/app/v2.css");
    expect(css).toContain(".product-badge, .eyebrow, .choice-hint, .choice-delta");
    expect(css).toContain("font-size: 14px;");
    const delta = css.slice(css.lastIndexOf(".choice-delta {"));
    expect(delta).toContain("white-space: normal");
  });
});
