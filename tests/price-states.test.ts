import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { priceApprovalSummary, priceStateHeadline } from "../src/lib/price-approval";
import type { ShopConfig } from "../src/lib/schema";
import { demoConfig } from "../src/lib/seed";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

/** Four visible products, one per situation, everything else hidden. */
function fixture(): ShopConfig {
  const config = structuredClone(demoConfig) as ShopConfig;
  const base = config.products[0];
  const make = (id: string, patch: Partial<ShopConfig["products"][number]>) => ({
    ...structuredClone(base),
    id,
    slug: id,
    active: true,
    saleMode: "detailed" as const,
    pricingMode: "fixed" as const,
    combinationPrices: [],
    packs: [],
    customerChoices: [],
    ...patch,
  });
  config.products = [
    make("seeded-priced", { startingPrice: "200", seededPrice: true }),
    make("approved-priced", { startingPrice: "250", seededPrice: false }),
    make("quote-only", { saleMode: "quote", startingPrice: "", seededPrice: true }),
    make("no-price", { startingPrice: "", seededPrice: false }),
    make("hidden", { active: false, startingPrice: "100", seededPrice: true }),
  ];
  config.papers = [
    { ...config.papers[0], id: "paper-unpriced", pricePerUnit: "0" },
    { ...config.papers[0], id: "paper-priced", pricePerUnit: "10" },
  ];
  config.finishing = [
    { ...config.finishing[0], id: "fin-unpriced", price: "0" },
    { ...config.finishing[0], id: "fin-priced", price: "5" },
  ];
  config.shipping = config.shipping.map((zone) => ({ ...zone, enabled: false }));
  config.settings.pricesVerified = false;
  return config;
}

describe("three price states, one counting logic", () => {
  it("counts base shown/approved/preliminary from seededPrice, not the global flag alone", () => {
    const { states, blocked } = priceApprovalSummary(fixture());
    expect(states.activeProducts).toBe(4);
    expect(states.base).toEqual({ shown: 2, approved: 1, preliminary: 1 });
    expect(states.needsAttention).toBe(2); // 1 missing + 1 preliminary
    expect(blocked).toBe(true);
    expect(priceStateHeadline(states)).toBe("1 منتج من غير سعر");
  });

  it("technical add-ons and human confirmation are separate states", () => {
    const { states } = priceApprovalSummary(fixture());
    expect(states.technical.papersUnpriced).toBe(1);
    expect(states.technical.finishingUnpriced).toBe(1);
    expect(states.technical.unapproved).toBe(2);
    expect(states.confirmation).toEqual({
      quote: 1,
      missing: 1,
      shippingUnconfirmed: true,
      products: 2,
    });
  });

  it("empty master lists are gaps, never «كله متسعّر»", () => {
    const config = fixture();
    config.papers = [];
    config.finishing = [];
    const { states } = priceApprovalSummary(config);
    expect(states.technical.unapproved).toBe(2);
  });

  it("no visible products never reads as preliminary prices (the 0/0/0 bug)", () => {
    const config = fixture();
    config.products = config.products.map((p) => ({ ...p, active: false }));
    const { states } = priceApprovalSummary(config);
    expect(states.activeProducts).toBe(0);
    expect(states.needsAttention).toBe(0);
    expect(priceStateHeadline(states)).toBe("مفيش منتجات ظاهرة لسه");
  });

  it("policy approval approves every shown base price", () => {
    const config = fixture();
    config.settings.pricesVerified = true;
    config.products = config.products.filter((p) => p.id !== "no-price");
    const { states } = priceApprovalSummary(config);
    expect(states.base).toEqual({ shown: 2, approved: 2, preliminary: 0 });
    expect(priceStateHeadline(states)).toBe("الأسعار الأساسية معتمدة");
  });

  it("all base prices reviewed but policy off is its own headline", () => {
    const config = fixture();
    config.products = config.products
      .filter((p) => p.id !== "no-price")
      .map((p) => ({ ...p, seededPrice: false }));
    const { states } = priceApprovalSummary(config);
    expect(states.needsAttention).toBe(0);
    expect(priceStateHeadline(states)).toContain("اعتماد سياسة الظهور لسه");
  });
});

describe("dashboard wording and home order", () => {
  const queue = read("src/components/work-queue.tsx");
  const center = read("src/components/price-center.tsx");

  it("home order: intervention, readiness, price centre, today queue, reports", () => {
    const order = ["إيه اللي محتاجك دلوقتي؟", "جاهزية البيع", "{!production && children}", "طابور التشغيل اليوم", "home-reports"];
    const positions = order.map((text) => queue.indexOf(text));
    expect(positions.every((pos) => pos >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  it("readiness groups blocking vs improving, products as success", () => {
    expect(queue).toContain("يمنع التسعير الدقيق");
    expect(queue).toContain("يحسن التشغيل");
    expect(queue).toContain("المنتجات جاهزة");
  });

  it("production filters only render on the production screen", () => {
    expect(queue).toContain("{work && production && <div className=\"queue-links\">");
    expect(queue).toContain("{work && production && <div className=\"queue-filters\">");
  });

  it("four approval buttons with explanations, wired to real actions", () => {
    for (const label of [
      "مراجعة الأسعار منتجًا منتجًا",
      "اعتماد السعر الأساسي",
      "اعتماد سياسة ظهور السعر",
      "فتح بيانات الورق والتشطيب الناقصة",
    ]) expect(center).toContain(label);
    const admin = read("src/components/admin.tsx");
    expect(admin).toContain("approveBasePrice=");
    expect(admin).toContain("seededPrice: false");
    expect(admin).toContain("priceStateHeadline(homePriceSummary.states)");
  });

  it("storefront: one clarification, shipping line, no repeated preliminary", () => {
    const product = read("src/components/v2/product.tsx");
    const cart = read("src/components/v2/cart-page.tsx");
    const storefront = read("src/components/v2/storefront.tsx");
    expect(product).toContain("إجمالي الطباعة قبل الشحن — التأكيد النهائي على واتساب");
    expect(product).toContain("الشحن يتم تأكيده حسب المحافظة والعنوان على واتساب");
    expect(cart).toContain("إجمالي الطباعة قبل الشحن — التأكيد النهائي على واتساب");
    expect(cart).toContain("الشحن يتم تأكيده حسب المحافظة والعنوان على واتساب");
    expect(cart).not.toContain("الإجمالي المبدئي");
    expect(cart).not.toContain("سعر مبدئي يُأكد على واتساب قبل التنفيذ");
    expect(storefront).not.toContain("سعر مبدئي فوري");
    expect(storefront).not.toContain("تكلفة مبدئية بتظهر");
  });

  it("dashboard text is big in screens, popups and scroll areas", () => {
    const css = read("src/app/v2.css");
    expect(css).toContain(".admin-shell { font-size: 17.5px");
    expect(css).toContain(".admin-modal {");
    expect(css).toContain("font-size: 17.5px; line-height: 1.75;");
    expect(css).toContain(".product-editor-modal");
    expect(css).toContain("scrollbar-width: thin");
  });
});
