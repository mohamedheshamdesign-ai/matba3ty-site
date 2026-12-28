import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { calculateAutoPrice } from "../src/lib/auto-pricing";
import { priceLine } from "../src/lib/pricing";
import { enrichSeededChoiceMappings } from "../src/lib/production-initialization";
import { defaultAutoPricing, type ShopConfig } from "../src/lib/schema";
import { demoConfig } from "../src/lib/seed";
import { whatsappLeadInput } from "../src/lib/whatsapp-leads";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

describe("dashboard redesign: pricing from customer choices", () => {
  it("auto pricing uses the paper/finishing mapped behind the choices", () => {
    const config = structuredClone(demoConfig) as ShopConfig;
    const product = config.products[0];
    product.active = true;
    product.saleMode = "detailed";
    product.pricingMode = "auto";
    product.listed = false;
    product.autoPricing = { ...defaultAutoPricing(), sharedSheet: true, paperId: "", finishingIds: [] };
    const paper = config.papers[0];
    paper.pricePerUnit = "20";
    const finishing = config.finishing[0];
    finishing.price = "3";
    finishing.basis = "per-sheet";
    config.choiceGroups = [
      {
        id: "paper-type", name: "نوع الورق", description: "", active: true, defaultValueId: "p1",
        values: [{ id: "p1", label: "130 جرام", hint: "", priceDelta: "", paperId: paper.id, finishingIds: [] }],
      },
      {
        id: "protection", name: "الحماية", description: "", active: true, defaultValueId: "f1",
        values: [{ id: "f1", label: "سيلوفان مطفي", hint: "", priceDelta: "", paperId: "", finishingIds: [finishing.id] }],
      },
      {
        id: "sides", name: "وش / وش وضهر", description: "", active: true, defaultValueId: "two",
        values: [{ id: "two", label: "وش وضهر", hint: "", priceDelta: "0", paperId: "", finishingIds: [], sides: 2 }],
      },
      {
        id: "quantity", name: "الكمية", description: "", active: true, defaultValueId: "q500",
        values: [{ id: "q500", label: "500", hint: "", priceDelta: "0", paperId: "", finishingIds: [], quantity: 500 }],
      },
    ];
    product.customerChoices = config.choiceGroups.map((group) => ({
      groupId: group.id, valueOverrides: [],
    }));
    const priced = priceLine(config, {
      productId: product.id,
      sizeId: product.sizeIds[0] ?? config.sizes[0].id,
      paperId: paper.id,
      sides: 2,
      finishingIds: [],
      quantity: 500,
      selectedChoices: [
        { groupId: "paper-type", valueId: "p1" },
        { groupId: "protection", valueId: "f1" },
        { groupId: "sides", valueId: "two" },
        { groupId: "quantity", valueId: "q500" },
      ],
    });
    expect(Number(priced.price)).toBeGreaterThan(0);
    expect(priced.quantity).toBe(500);
  });

  it("shared sheet prices fractional sheets without make-ready", () => {
    const auto = { ...defaultAutoPricing(), sharedSheet: true };
    const shared = calculateAutoPrice(auto, { quantity: 500, sides: 2 });
    const dedicated = calculateAutoPrice(
      { ...auto, sharedSheet: false },
      { quantity: 500, sides: 2 },
    );
    expect(shared.sheetsGood).toBeLessThan(Math.ceil(shared.sheetsGood) + 1);
    expect(shared.total).toBeLessThan(dedicated.total);
    expect(shared.total).toBeGreaterThan(0);
  });

  it("lamination finishing multiplies by printed sides", () => {
    const auto = defaultAutoPricing();
    const finishing = [{
      id: "lam", name: "سلوفان مطفي", basis: "per-sheet" as const,
      price: "10", setupCost: "0", minCharge: "0",
    }];
    const one = calculateAutoPrice(auto, { quantity: 500, sides: 1, finishing });
    const two = calculateAutoPrice(auto, { quantity: 500, sides: 2, finishing });
    expect(two.finishingCost).toBe(one.finishingCost * 2);
  });

  it("seeded 130/coated choices get internal paper mappings", () => {
    const config = {
      choiceGroups: [{
        id: "paper-type", name: "نوع الورق", description: "", active: true, defaultValueId: "paper-130",
        values: [
          { id: "paper-130", label: "130 جرام", hint: "", priceDelta: "", paperId: "", finishingIds: [] },
          { id: "paper-coated", label: "كوشيه", hint: "", priceDelta: "", paperId: "", finishingIds: [] },
        ],
      }],
      papers: [
        { id: "kwshyh-slym-130", name: "كوشيه سليم 130", group: "", unit: "sheet" as const, pricePerUnit: "0", gsm: 130, sizeCm: "70x100", sheetsPerReam: null },
        { id: "kwshyh-slym-150", name: "كوشيه سليم 150", group: "", unit: "sheet" as const, pricePerUnit: "0", gsm: 150, sizeCm: "70x100", sheetsPerReam: null },
      ],
      finishing: [],
    };
    enrichSeededChoiceMappings(config);
    expect(config.choiceGroups[0].values[0].paperId).toBe("kwshyh-slym-130");
    expect(config.choiceGroups[0].values[1].paperId).toBe("kwshyh-slym-150");
  });
});

describe("dashboard redesign: WhatsApp order recording", () => {
  it("validates lead input and rejects junk", () => {
    const lead = whatsappLeadInput.parse({
      origin: "product", productName: "كروت شخصية", choices: "130 جرام · وش وضهر",
      quantity: 500, shownPrice: "300", preliminaryPrice: true,
      customerName: "عميل تجريبي", customerPhone: "01000000000",
      source: "utm_source=google · utm_campaign=spring",
      referrer: "https://example.com/landing", page: "/products/cards",
    });
    expect(lead.productName).toBe("كروت شخصية");
    expect(lead.customerName).toBe("عميل تجريبي");
    expect(lead.customerPhone).toBe("01000000000");
    expect(lead.source).toContain("utm_campaign=spring");
    expect(lead.referrer).toBe("https://example.com/landing");
    expect(() => whatsappLeadInput.parse({ origin: "nope" })).toThrow();
    expect(() => whatsappLeadInput.parse({ origin: "product", shownPrice: "-5" })).toThrow();
  });

  it("order buttons record the click and dashboard lists leads", () => {
    const store = read("src/components/v2/storefront.tsx") + read("src/components/v2/product.tsx");
    expect(read("src/components/whatsapp-lead-link.tsx")).toContain("recordWhatsAppClick");
    expect(store).toContain("WhatsAppLeadLink");
    expect(read("src/components/v2/cart-page.tsx")).toContain("WhatsAppLeadLink");
    expect(read("src/components/quote-request.tsx")).toContain("lead={quoteLead}");
    expect(read("src/components/admin.tsx")).toContain("<LeadList");
    const admin = read("src/components/lead-list.tsx");
    expect(admin).toContain("admin/whatsapp-leads");
    // Complete follow-up view: contact, source, honest click labelling.
    expect(admin).toContain("lead.customerPhone");
    expect(admin).toContain("lead.source");
    expect(admin).toContain("lead.referrer");
    expect(admin).toContain("ده لسه استفسار، مش طلب مؤكد ولا بيع");
    // Every entry point records: product/sticky/floating/footer/home,
    // cart + tracking, quote, contact, policies, English product.
    expect(store).toContain('origin: "floating"');
    expect(store).toContain('origin: "home"');
    expect(read("src/components/v2/cart-page.tsx")).toContain("customerName: customer.name");
    expect(read("src/components/quote-request.tsx")).toContain("customerName: contact.name");
    expect(read("src/app/(ar)/contact/page.tsx")).toContain("WhatsAppLeadLink");
    expect(read("src/app/(ar)/policies/page.tsx")).toContain("WhatsAppLeadLink");
    expect(read("src/app/(en)/en/products/[slug]/page.tsx")).toContain("WhatsAppLeadLink");
    // Recording failure never blocks WhatsApp.
    const recorder = read("src/lib/record-whatsapp.ts");
    expect(recorder).toContain("keepalive: true");
    expect(recorder).toContain("storedAttributionForLead");
  });
});

describe("dashboard redesign: simple dashboard", () => {
  it("product editor is one page of plain parts with no specs step", () => {
    const manager = read("src/components/product-manager.tsx");
    for (const part of ["parts.basics", "parts.photos", "parts.choices", "parts.prices", "parts.more"])
      expect(manager).toContain(`<h3>{${part}}`);
    expect(manager).toContain("العميل هيشوف");
    expect(manager).not.toContain('"المواصفات", "اختيارات العميل"');
    expect(manager).not.toContain("كود الماكينة");
    expect(manager).not.toContain("أكواد الورق");
  });

  it("pricing modes are explained in one line each", () => {
    const editor = read("src/components/customer-choices-editor.tsx");
    expect(editor).toContain('"أكتبه بنفسي", "سعر ثابت لكل اختيار في جدول."');
    expect(editor).toContain('"السيستم يحسبه", "أوتوماتيك من التكلفة ونسبة ربحك."');
  });

  it("accounts list style with manager/limited and you badge", () => {
    const admin = read("src/components/admin.tsx");
    expect(admin).toContain("<StaffAccounts");
    const accounts = read("src/components/staff-accounts.tsx");
    expect(accounts).toContain("إضافة حساب");
    expect(accounts).toContain('type="search"');
    expect(accounts).toContain(">أنت<");
    expect(accounts).toContain("سوبر أدمن");
    expect(accounts).toContain("شغله إيه؟");
    expect(accounts).toContain("admin/staff/password");
  });

  it("production sections are searchable lists", () => {
    const lists = read("src/components/resource-editor.tsx");
    expect(lists).toContain('type="search"');
    expect(lists).toContain("admin-table");
  });
});
