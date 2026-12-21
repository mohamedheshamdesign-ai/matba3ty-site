import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  autoCombinationPrices,
  autoPriceForSelection,
  calculateAutoPrice,
} from "../src/lib/auto-pricing";
import { resolveCustomerChoices } from "../src/lib/customer-choices";
import { fixSalesClaim } from "../src/lib/display-text";
import { priceApprovalSummary } from "../src/lib/price-approval";
import { priceLine, publicCatalog } from "../src/lib/pricing";
import { normalizeStoredConfig } from "../src/lib/production-initialization";
import { defaultAutoPricing, type ShopConfig } from "../src/lib/schema";
import { demoConfig } from "../src/lib/seed";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

/** One automatic product whose paper/protection choices are mapped to
 * priced master data, plus sides and quantity groups. */
function autoFixture() {
  const config = structuredClone(demoConfig) as ShopConfig;
  const cheapPaper = config.papers[0];
  cheapPaper.pricePerUnit = "10";
  cheapPaper.unit = "sheet";
  const dearPaper = config.papers[1];
  dearPaper.pricePerUnit = "30";
  dearPaper.unit = "sheet";
  const lamination = config.finishing[0];
  lamination.name = "سيلوفان مطفي";
  lamination.basis = "per-sheet";
  lamination.price = "4";
  lamination.setupCost = "0";
  lamination.minCharge = "0";
  config.choiceGroups = [
    {
      id: "paper-type", name: "نوع الورق", description: "", active: true, defaultValueId: "p-cheap",
      values: [
        { id: "p-cheap", label: "100 جرام", hint: "", priceDelta: "", paperId: cheapPaper.id, finishingIds: [] },
        { id: "p-dear", label: "300 جرام", hint: "", priceDelta: "999", paperId: dearPaper.id, finishingIds: [] },
      ],
    },
    {
      id: "protection", name: "الحماية", description: "", active: true, defaultValueId: "none",
      values: [
        { id: "none", label: "بدون سيلوفان", hint: "", priceDelta: "0", paperId: "", finishingIds: [] },
        { id: "matte", label: "سيلوفان مطفي", hint: "", priceDelta: "999", paperId: "", finishingIds: [lamination.id] },
      ],
    },
    {
      id: "sides", name: "الطباعة", description: "", active: true, defaultValueId: "one",
      values: [
        { id: "one", label: "وش واحد", hint: "", priceDelta: "0", paperId: "", finishingIds: [], sides: 1 },
        { id: "two", label: "وش وضهر", hint: "", priceDelta: "0", paperId: "", finishingIds: [], sides: 2 },
      ],
    },
    {
      id: "quantity", name: "الكمية", description: "", active: true, defaultValueId: "q100",
      values: [
        { id: "q100", label: "100", hint: "", priceDelta: "0", paperId: "", finishingIds: [], quantity: 100 },
        { id: "q1000", label: "1000", hint: "", priceDelta: "0", paperId: "", finishingIds: [], quantity: 1000 },
      ],
    },
  ];
  const product = config.products[0];
  product.active = true;
  product.saleMode = "detailed";
  product.pricingMode = "auto";
  product.listed = false;
  product.autoPricing = {
    ...defaultAutoPricing(),
    sharedSheet: true,
    paperId: "",
    finishingIds: [],
    paperSheetPrice: "0",
    finishingPerSheet: "0",
    minPrice: "0",
    roundingStep: 1,
  };
  product.customerChoices = config.choiceGroups.map((group) => ({
    groupId: group.id,
    valueOverrides: [],
  }));
  for (const other of config.products.slice(1)) other.active = false;
  return { config, product, cheapPaper, dearPaper, lamination };
}

function picked(config: ShopConfig, product: ShopConfig["products"][number], ids: Record<string, string>) {
  return resolveCustomerChoices(config, product).map((group) => ({
    group,
    value: group.values.find((value) => value.id === ids[group.id]) ?? group.values[0],
  }));
}
const base = { "paper-type": "p-cheap", protection: "none", sides: "one", quantity: "q100" };

describe("PR #23 fixes: automatic pricing follows the mapping", () => {
  it("changing paper, finishing and quantity each moves cost and price", () => {
    const { config, product } = autoFixture();
    const cheap = autoPriceForSelection(config, product, picked(config, product, base));
    const dear = autoPriceForSelection(config, product, picked(config, product, { ...base, "paper-type": "p-dear" }));
    const laminated = autoPriceForSelection(config, product, picked(config, product, { ...base, protection: "matte" }));
    const more = autoPriceForSelection(config, product, picked(config, product, { ...base, quantity: "q1000" }));
    expect(cheap.total).toBeGreaterThan(0);
    expect(dear.result.paperCost).toBeGreaterThan(cheap.result.paperCost);
    expect(dear.total!).toBeGreaterThan(cheap.total!);
    expect(laminated.result.finishingCost).toBeGreaterThan(0);
    expect(laminated.total!).toBeGreaterThan(cheap.total!);
    expect(more.total!).toBeGreaterThan(cheap.total!);
    // Per-piece price falls as quantity grows (shared sheet).
    expect(more.total! / 1000).toBeLessThan(cheap.total! / 100);
  });

  it("a priced mapping is not double-charged with its manual delta", () => {
    const { config, product } = autoFixture();
    const dear = autoPriceForSelection(config, product, picked(config, product, { ...base, "paper-type": "p-dear" }));
    expect(dear.delta).toBe(0);
    const laminated = autoPriceForSelection(config, product, picked(config, product, { ...base, protection: "matte" }));
    expect(laminated.delta).toBe(0);
  });

  it("manual delta is the fallback while the mapping is unpriced", () => {
    const { config, product, lamination } = autoFixture();
    lamination.price = "0";
    const laminated = autoPriceForSelection(config, product, picked(config, product, { ...base, protection: "matte" }));
    expect(laminated.delta).toBe(999);
    expect(laminated.total).toBeGreaterThan(0);
  });

  it("zero or missing cost is not priced, never a sellable 0", () => {
    const { config, product, cheapPaper, dearPaper } = autoFixture();
    cheapPaper.pricePerUnit = "0";
    dearPaper.pricePerUnit = "0";
    const unpriced = autoPriceForSelection(config, product, picked(config, product, base));
    expect(unpriced.total).toBeNull();
    const zero = calculateAutoPrice(
      { ...defaultAutoPricing(), paperSheetPrice: "0", clickCost: "0", setupCost: "0", minPrice: "0" },
      { quantity: 100, sides: 1 },
    );
    expect(zero.missing.length).toBeGreaterThan(0);
    expect(autoCombinationPrices(config, product).entries).toHaveLength(0);
  });

  it("combination table covers paper and protection, matching the server price", () => {
    const { config, product } = autoFixture();
    const { entries, matrixGroupIds } = autoCombinationPrices(config, product);
    expect(matrixGroupIds).toEqual(["paper-type", "protection", "sides", "quantity"]);
    expect(entries).toHaveLength(16);
    const entry = entries.find((item) =>
      item.selections.some((sel) => sel.valueId === "p-dear") &&
      item.selections.some((sel) => sel.valueId === "matte") &&
      item.selections.some((sel) => sel.valueId === "q100"));
    const server = priceLine(config, {
      productId: product.id,
      sizeId: product.sizeIds[0] ?? config.sizes[0].id,
      paperId: product.paperIds[0] ?? config.papers[0].id,
      sides: 1,
      finishingIds: [],
      quantity: 100,
      selectedChoices: entry!.selections,
    });
    expect(Number(server.price)).toBe(Number(entry!.price));
  });
});

describe("PR #23 fixes: price approval center", () => {
  it("automatic products with a computed price count as priced", () => {
    const { config, product } = autoFixture();
    const summary = priceApprovalSummary(config);
    expect(summary.blocked).toBe(false);
    expect(summary.priced).toHaveLength(1);
    expect(summary.priced[0].automatic).toBe(true);
    expect(summary.priced[0].price).toBeGreaterThan(0);
    expect(summary.missing).toHaveLength(0);
    void product;
  });

  it("unpriced automatic product blocks approval with a plain reason", () => {
    const { config, cheapPaper, dearPaper } = autoFixture();
    cheapPaper.pricePerUnit = "0";
    dearPaper.pricePerUnit = "0";
    const summary = priceApprovalSummary(config);
    expect(summary.blocked).toBe(true);
    expect(summary.missing[0].reason).toContain("الأوتوماتيك");
    // The server enforces the same lock on the settings save.
    const admin = read("src/lib/admin.ts");
    expect(admin).toContain("priceApprovalSummary(after)");
    expect(admin).toContain("كمّل أسعارهم من مركز اعتماد الأسعار");
  });
});

describe("PR #23 fixes: stored claim, footer number, title, header, cards", () => {
  it("only the exact sales claim is replaced, other owner text survives", () => {
    expect(fixSalesClaim("الأكثر طلبًا")).toBe("اختيار مقترح");
    expect(fixSalesClaim("ورق تقيل — الأكثر طلبًا عندنا")).toBe("ورق تقيل — اختيار مقترح عندنا");
    expect(fixSalesClaim("نص المالك زي ما هو")).toBe("نص المالك زي ما هو");
    const stored = structuredClone(demoConfig) as unknown as Record<string, unknown>;
    const groups = stored.choiceGroups as { values: { hint: string }[] }[];
    if (groups?.[0]?.values?.[0]) groups[0].values[0].hint = "الأكثر طلبًا";
    const normalized = normalizeStoredConfig(stored);
    expect(JSON.stringify(normalized)).not.toContain("الأكثر طلبًا");
  });

  it("footer WhatsApp comes from settings, never hardcoded", () => {
    const storefront = read("src/components/v2/storefront.tsx");
    expect(storefront).not.toContain("+201515775759");
    expect(storefront).toContain("+{whatsapp}");
    const config = structuredClone(demoConfig) as ShopConfig;
    config.settings.whatsapp = "201012345678";
    expect(publicCatalog(config).settings.whatsapp).toBe("201012345678");
    config.settings.whatsapp = "";
    // Documented fallback only while the owner settings are empty.
    expect(publicCatalog(config).settings.whatsapp).toBe("201515775759");
  });

  it("keeps the owner-approved homepage title", () => {
    expect(read("src/app/(ar)/page.tsx")).toContain(
      "مطبعتي | مطبعة أونلاين في مصر — مطبوعات شغلك من مكان واحد",
    );
  });

  it("hidden category strip is inert and targets stay 44px; cards stay calm", () => {
    const storefront = read("src/components/v2/storefront.tsx");
    expect(storefront).toContain("inert={stripHidden}");
    const css = read("src/app/v2.css");
    expect(css).toContain('.site-header.compact .catalog-search > button[type="submit"] { width: 44px; height: 44px; }');
    expect(css).not.toContain("font-size: 11.5px");
    expect(css).not.toMatch(/\.card-desc \{ display: none/);
    expect(css).toContain("visibility: hidden");
  });

  it("automatic editor leads with three levers and a real-choice example", () => {
    const editor = read("src/components/customer-choices-editor.tsx");
    expect(editor).toContain("ظبط 3 حاجات بس");
    expect(editor).toContain("ده السعر اللي العميل هيشوفه");
    expect(editor).toContain("autoPriceForSelection");
    expect(editor).toContain("التبديل بين الطريقتين مش بيضيّع");
    // No duplicated lever fields inside the advanced area.
    expect(editor.match(/نسبة الربح ٪/g)).toHaveLength(1);
    expect(editor.match(/أقل سعر للشغلانة/g)).toHaveLength(1);
  });
});
