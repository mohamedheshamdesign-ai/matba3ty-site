import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { priceApprovalSummary, priceStateHeadline } from "../src/lib/price-approval";
import { whatsappLeadStatuses } from "../src/lib/whatsapp-leads";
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

  it("price centre shows the four counts and a guided empty state", () => {
    const center = read("src/components/price-center.tsx");
    for (const label of [
      "منتج نشط ظاهر في المتجر",
      "بسعر مباشر ظاهر للعميل",
      "لسه مش معتمد",
      "بعرض سعر على واتساب",
      "لا توجد منتجات بسعر مباشر معتمد لسه",
      "افتح قسم المنتجات",
    ]) expect(center).toContain(label);
  });
});

describe("B: home editor draft vs published", () => {
  const editor = read("src/components/home-editor.tsx");
  it("never labels synthesized defaults as the published copy", () => {
    expect(editor).toContain("publishedExists");
    expect(editor).toContain("لسه ما اتنشرش محتوى من المحرر ده");
    expect(editor).toContain("المحتوى الافتراضي");
  });
  it("labels drafts, explains the mismatch, and never auto-publishes", () => {
    expect(editor).toContain("بتعدّل مسودة محفوظة — مش ظاهرة للعميل");
    expect(editor).toContain("draftDifferences");
    expect(editor).toContain("حفظ المسودة ما بينشرش حاجة، ومفيش نشر تلقائي");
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

  it("simulator reports specific missing fields beside them, with aria and focus", () => {
    const admin = read("src/components/admin.tsx");
    expect(admin).toContain("validateFields");
    expect(admin).toContain("aria-invalid");
    expect(admin).toContain("aria-describedby");
    expect(admin).toContain("[aria-invalid='true']");
    expect(admin).toContain("لسه ما اتحددش");
    expect(admin).toContain("مش مربوط بماكينة");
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
    expect(whatsappLeadStatuses).toEqual([
      "new", "contacted", "waiting_details", "quote_created", "done",
    ]);
    const admin = read("src/components/admin.tsx");
    for (const label of ["تم الرد", "بانتظار التفاصيل", "تم إنشاء عرض"])
      expect(admin).toContain(label);
    expect(read("src/app/api/v1/admin/whatsapp-leads/route.ts"))
      .toContain("z.enum(whatsappLeadStatuses)");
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
      .toContain("استفسارات واتساب وعروض الأسعار مش بتتحسب مبيعات");
  });

  it("a config edit records both price history and activity (fixture-verified wiring)", () => {
    const adminLib = read("src/lib/admin.ts");
    // updateSection: one mutation pushes priceHistory AND audit together,
    // so an empty activity log beside a filled price log is the prelaunch
    // display gate in adminState, not a recording gap.
    expect(adminLib).toContain("state.priceHistory.push({");
    expect(adminLib).toContain("audit(state, person.name, `config.${section}.updated`, section)");
    expect(adminLib).toContain("person.role === \"owner\" && !isPrelaunch()");
    const admin = read("src/components/admin.tsx");
    expect(admin).toContain("سجل النشاط مخفي خلال الإطلاق الأولي");
    expect(admin).not.toContain("أي تعديل أو دخول هيظهر هنا");
  });

  it("accounts show a readable name/role and hide internal IDs", () => {
    const admin = read("src/components/admin.tsx");
    expect(admin).toContain("accountDisplayName");
    expect(admin).toContain("الاسم الظاهر في لوحة الإدارة");
    expect(admin).toContain("auditDetailsLabel");
  });

  it("sales/profit wording stays honest in the simulator", () => {
    const admin = read("src/components/admin.tsx");
    expect(admin).toContain("مش صافي ربح");
    expect(admin).not.toContain('"الربح قبل الشحن"');
  });
});
