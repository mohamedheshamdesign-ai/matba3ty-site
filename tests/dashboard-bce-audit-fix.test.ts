import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { priceApprovalSummary, priceStateHeadline } from "../src/lib/price-approval";
import { publicAudit } from "../src/lib/audit-view";
import { leadStage, leadStageName, leadStages, whatsappLeadStatuses } from "../src/lib/lead-status";
import { report } from "../src/lib/admin";
import type { ShopConfig } from "../src/lib/schema";
import { demoConfig } from "../src/lib/seed";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

function configWith(products: Partial<ShopConfig["products"][number]>[]): ShopConfig {
  const config = structuredClone(demoConfig) as ShopConfig;
  const base = config.products[0];
  config.products = products.map((patch, index) => ({
    ...structuredClone(base),
    id: `fixture-${index}`,
    slug: `fixture-${index}`,
    active: true,
    saleMode: "detailed" as const,
    pricingMode: "fixed" as const,
    combinationPrices: [],
    packs: [],
    customerChoices: [],
    startingPrice: "",
    seededPrice: false,
    ...patch,
  }));
  config.settings.pricesVerified = false;
  return config;
}

describe("B: price centre wording and separate counts", () => {
  it("all-quote storefront: visible products, but no approved direct price", () => {
    const { states } = priceApprovalSummary(configWith([
      { saleMode: "quote" },
      { saleMode: "quote" },
      { saleMode: "quote", active: false },
    ]));
    expect(states.counts).toEqual({ active: 2, directPriced: 0, unapproved: 0, quote: 2 });
    expect(priceStateHeadline(states)).toBe("لا توجد منتجات بسعر مباشر معتمد");
  });

  it("only preliminary direct prices: still no approved direct price", () => {
    const { states } = priceApprovalSummary(configWith([
      { startingPrice: "200", seededPrice: true },
      { saleMode: "quote" },
    ]));
    expect(states.counts).toEqual({ active: 2, directPriced: 1, unapproved: 1, quote: 1 });
    expect(priceStateHeadline(states)).toBe("لا توجد منتجات بسعر مباشر معتمد");
  });

  it("missing price still outranks the approved-direct headline", () => {
    const { states } = priceApprovalSummary(configWith([
      { startingPrice: "" },
      { saleMode: "quote" },
    ]));
    expect(states.counts.unapproved).toBe(1);
    expect(priceStateHeadline(states)).toContain("من غير سعر");
  });

  it("price centre counts every state and guides the empty state", () => {
    const center = read("src/components/price-center.tsx");
    for (const label of [
      'missing: "من غير سعر"',
      'waiting: "مستني موافقتك"',
      'approved: "معتمد"',
      'quote: "بعرض سعر"',
      "لسه مفيش منتجات ظاهرة في المتجر",
    ]) expect(center).toContain(label);
  });
});

describe("B: home editor draft vs published", () => {
  const editor = read("src/components/home-editor.tsx");
  it("says when the page is still the site's own, not a published copy", () => {
    expect(editor).toContain("publishedExists");
    expect(editor).toContain("النسخة الأصلية: ده اللي العميل شايفه دلوقتي");
  });
  it("labels drafts, lists what will change before publishing, and never auto-publishes", () => {
    expect(editor).toContain("بتعدّل مسودة محفوظة — مش ظاهرة للعميل");
    expect(editor).toContain("homeChanges(initial, value, names)");
    expect(editor.indexOf('data-action="confirm-publish"')).toBeGreaterThan(0);
    expect(editor).toContain("الحفظ مش بينشر.");
  });
});

describe("C: quick order and simulator guidance", () => {
  it("quick order names exactly what is missing, with setup links", () => {
    const sales = read("src/components/sales.tsx");
    expect(sales).not.toContain("فعّل المنتجات ومناطق الشحن أولاً");
    expect(sales).toContain("مفيش منتج متاح للطلب السريع دلوقتي");
    expect(sales).toContain("مفيش منطقة شحن مفعّلة");
    expect(sales).toContain('openSection("products")');
    expect(sales).toContain('openSection("shipping")');
    expect(sales).toContain("مفيش حاجة هتتفعّل لوحدها");
  });

  it("the price calculator names what is missing beside its field, and guesses nothing", () => {
    const calculator = read("src/components/price-calculator.tsx");
    expect(calculator).toContain("aria-invalid");
    expect(calculator).toContain("aria-describedby");
    expect(calculator).toContain("لسه ما اتحددش");
    expect(calculator).toContain("لسه مفيش ماكينة مسجلة");
    expect(calculator).toContain('paperSheetPrice: "0", clickCost: "0"');
  });

  it("duplicate choice groups are disambiguated by linked products, not IDs", () => {
    const choices = read("src/components/customer-choices-editor.tsx");
    expect(choices).toContain("اسم مكرر");
    expect(choices).toContain("مش مربوطة بمنتج لسه");
    expect(choices).not.toContain('<small dir="ltr">{group.id}</small>');
  });
});

describe("E: WhatsApp lead follow-up, activity, accounts, sales wording", () => {
  it("follow-up stages extend the model without invalidating stored values", () => {
    // Four stages to choose from; the five older values stay readable.
    expect(Object.keys(leadStages)).toEqual(["new", "following", "converted", "lost"]);
    for (const older of ["new", "contacted", "waiting_details", "quote_created", "done"] as const) {
      expect(whatsappLeadStatuses).toContain(older);
      expect(leadStageName(older)).toBeTruthy();
    }
    expect(leadStage("quote_created")).toBe("following");
    // Finished is not the same as sold: the old value never said how it ended.
    expect(leadStage("done")).toBe("done");
  });

  it("leads are never counted as sales: the report reads orders only", () => {
    const delivered = {
      status: "delivered", paymentReversed: false,
      total: "300", discount: "0", shipping: "50",
      customer: { phone: "01000000000" },
      lines: [{ productName: "Fake", quantity: 100, price: "250", cost: "100", input: { productId: "fake" } }],
    };
    const result = report({ orders: [delivered] as never, quotations: [] });
    expect(result.revenue).toBe("250");
    expect(result.delivered).toBe(1);
    // The report input has no leads field at all; the UI says so plainly.
    expect(read("src/lib/admin.ts")).not.toContain("whatsappLeads: state.whatsappLeads, report");
    expect(read("src/components/admin.tsx"))
      .toContain("استفسارات واتساب وعروض الأسعار مش مبيعات");
  });

  it("a config edit records both price history and activity (fixture-verified wiring)", () => {
    const adminLib = read("src/lib/admin.ts");
    // updateSection: one mutation pushes priceHistory AND audit together.
    expect(adminLib).toContain("state.priceHistory.push({");
    expect(adminLib).toContain("audit(state, person.name, `config.${section}.updated`, section)");
    const admin = read("src/components/admin.tsx");
    expect(admin).not.toContain("سجل النشاط مخفي خلال الإطلاق الأولي");
    expect(admin).not.toContain("أي تعديل أو دخول هيظهر هنا");
  });

  it("the owner reads this shop's activity, without the old preview's", () => {
    const line = (actor: string, action: string, details: string) => ({ at: "2026-12-29T10:00:00.000Z", actor, action, details });
    const kept = [
      line("Owner", "config.products.updated", "products"),
      line("Owner", "order.status", "MT-REAL01: ready"),
      line("customer", "quote.requested", "Q-REAL01"),
    ];
    const hidden = [
      line("Sample worker", "config.products.updated", "products"),
      line("Owner", "order.status", "MT-DEMO01: ready"),
      line("customer", "quote.requested", "Q-DEMO01"),
      line("Owner", "staging.reset", ""),
      line("staging", "config.products.updated", "products"),
    ];
    const shown = publicAudit({
      audit: [...kept, ...hidden], staff: [{ name: "Owner" }],
      orders: [{ number: "MT-REAL01", prelaunch: true }, { number: "MT-DEMO01" }],
      quotations: [{ number: "Q-REAL01", prelaunch: true }, { number: "Q-DEMO01" }],
    } as never);
    expect(shown).toEqual(kept);
  });

  it("accounts show a readable name/role and hide internal IDs", () => {
    const admin = read("src/components/admin.tsx");
    expect(admin).toContain("accountDisplayName");
    expect(admin).toContain("auditDetailsLabel");
    const accounts = read("src/components/staff-accounts.tsx");
    expect(accounts).toContain("الاسم الظاهر");
    expect(accounts).not.toMatch(/<bdi[^>]*>\{(item|person)\.id\}/);
  });

  it("profit wording stays honest in the price card", () => {
    const ticket = read("src/components/price-ticket.tsx");
    expect(ticket).toContain("مش صافي ربح");
    expect(ticket).toContain("قبل الشحن");
  });
});
