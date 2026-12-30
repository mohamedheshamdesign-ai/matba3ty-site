import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { startingPriceInfo } from "../src/lib/discovery";
import { fixImageAlt, fixProductName } from "../src/lib/display-text";
import { arabicImageAlt } from "../src/lib/image-seo";
import { buildWhatsAppProductMessage } from "../src/lib/whatsapp-order";
import { productInfo, sitemapEntries } from "../src/lib/discoverability";
import type { Listing } from "../src/lib/discovery";
import type { ShopConfig } from "../src/lib/schema";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

describe("quick wins 2026-12-20", () => {
  it("starting price carries quantity, per-piece and cheapest selections", () => {
    const info = startingPriceInfo({
      saleMode: "detailed",
      customerChoices: [
        { id: "sides", name: "الطباعة", values: [
          { id: "one", label: "وش واحد" }, { id: "two", label: "وش وضهر" }] },
        { id: "quantity", name: "الكمية", values: [
          { id: "q100", label: "100", quantity: 100 },
          { id: "q250", label: "250", quantity: 250 }] },
      ],
      combinationPrices: [
        { selections: [{ groupId: "sides", valueId: "two" }, { groupId: "quantity", valueId: "q100" }], price: "180" },
        { selections: [{ groupId: "sides", valueId: "one" }, { groupId: "quantity", valueId: "q100" }], price: "150" },
      ],
    });
    expect(info?.price).toBe(150);
    expect(info?.quantity).toBe(100);
    expect(info?.perPiece).toBe(1.5);
    expect(info?.selections).toContainEqual({ groupId: "sides", valueId: "one" });
  });

  it("fixes product-name spelling and broken templated alt text", () => {
    expect(fixProductName("روشيتات")).toBe("روشتات");
    expect(fixProductName("استكرات وملصقات")).toBe("استيكر وملصقات");
    expect(fixProductName("اغلفة مذكرات")).toBe("أغلفة مذكرات");
    expect(fixProductName("فيليكس ( بانر مضئ )")).toBe("فليكس (بانر مضيء)");
    expect(fixProductName("اكلاشيهات (أختام)")).toBe("أكلاشيهات (أختام)");
    expect(fixImageAlt("علب مطبوعة مطبوعة بجودة عالية من مطبعتي في مصر"))
      .toBe("علب من مطبعتي");
    // The owner's own wording: no adjective whose gender can be wrong.
    expect(fixImageAlt("علب مطبوعة مطبوعة من مطبعتي", "علب مطبوعة")).toBe("علب مطبوعة من مطبعتي");
    expect(fixImageAlt("استيكر مطبوعة من مطبعتي في مصر", "استيكر")).toBe("استيكر من مطبعتي");
    expect(fixImageAlt("منيو مطبوعة من مطبعتي في مصر", "منيو")).toBe("منيو من مطبعتي");
    expect(fixImageAlt("كروت سودا على ترابيزة خشب", "كروت")).toBe("كروت سودا على ترابيزة خشب");
    expect(arabicImageAlt("تصميم لوجو")).not.toContain("مطبوعة");
    expect(arabicImageAlt("علب مطبوعة")).toBe("علب مطبوعة من مطبعتي");
  });

  it("WhatsApp product message asks about the artwork", () => {
    const message = buildWhatsAppProductMessage({
      productName: "كروت شخصية", options: "وش واحد", quantity: 100, price: 150, preliminary: true,
    });
    expect(message).toContain("التصميم: عندي تصميم جاهز / محتاج مساعدة في التصميم");
    expect(message).toContain("الإجمالي المبدئي");
  });

  it("product title carries search intent without a price", () => {
    const product = { name: "كروت شخصية", slug: "business-cards" } as Listing;
    const info = productInfo(product, "وصف");
    expect(info.title).toBe("طباعة كروت شخصية في مصر");
    const design = productInfo({ name: "تصميم لوجو", slug: "logo-design" } as Listing, "وصف");
    expect(design.title).toBe("تصميم لوجو في مصر");
  });

  it("sitemap entries carry lastmod", () => {
    const config = { products: [], categories: [] } as unknown as ShopConfig;
    const entries = sitemapEntries(config, "https://matba3ty.store");
    expect(entries.length).toBeGreaterThan(0);
    expect(entries.every((entry) => entry.lastModified instanceof Date)).toBe(true);
  });

  it("header shows the WhatsApp cart when cartOpen (owner request 2026-12-21)", () => {
    const store = read("src/components/v2/storefront.tsx");
    expect(store).toContain("{catalog.cartOpen && (");
    expect(store).not.toContain('className="mobile-track"');
    expect(store).toContain("trust-strip-list");
    expect(read("src/lib/home-copy.ts")).toContain("الطباعة من غير تعقيد");
    expect(store).not.toContain("موصى به");
  });

  it("quote form asks governorate only and offers WhatsApp equally", () => {
    const quote = read("src/components/quote-request.tsx");
    expect(quote).toContain("المحافظة بس دلوقتي");
    expect(quote).not.toContain("عنوان التسليم بالتفصيل");
    expect(quote).toContain("ملخص اللي اخترته");
    expect(quote).toContain("أو ابعت على واتساب على طول");
    expect(read("src/lib/quotations.ts")).toContain("destination: z.string().trim().min(2)");
  });

  it("analytics conversion events are wired without customer PII", () => {
    const record = read("src/lib/record-whatsapp.ts");
    expect(record).toContain('track(order ? "lead" : "contact"');
    const track = record.slice(record.indexOf("function measure"), record.indexOf("export function recordWhatsAppClick"));
    expect(track.length).toBeGreaterThan(100);
    expect(track).not.toContain("customerName");
    expect(track).not.toContain("customerPhone");
    expect(track).not.toContain("notes");
  });

  it("llms.txt describes the WhatsApp-first journey", () => {
    const llms = read("src/app/llms.txt/route.ts");
    expect(llms).toContain("الطلب أساسه واتساب");
    expect(llms).not.toContain("يؤكد الطلب، ثم يرسله");
  });

  it("dashboard home shows the WhatsApp leads queue", () => {
    const queue = read("src/components/work-queue.tsx");
    expect(queue).toContain("whatsapp-queue");
    expect(queue).toContain('open("leads")');
  });
});

import { turnaroundFor } from "../src/lib/turnaround";
describe("audit round 2", () => {
  it("an unapproved time is never shown as a promise, and owner text wins", () => {
    // Review of 2026-12-30: the card says what the page says.
    for (const categoryId of ["cards", "packaging", "large-format"])
      expect(turnaroundFor({ categoryId })).toEqual({ text: "الميعاد بنأكده معاك", preliminary: true });
    const own = turnaroundFor({ categoryId: "cards", turnaroundText: "يومين" });
    expect(own).toEqual({ text: "يومين", preliminary: false });
    const categoryOwn = turnaroundFor({ categoryId: "cards" }, { turnaroundText: "أسبوع" });
    expect(categoryOwn.preliminary).toBe(false);
    expect(turnaroundFor({ categoryId: "unknown", saleMode: "quote" }).text).toBe("الميعاد بنأكده معاك");
    // Owner-approved 2026-12-22: cards 24-48h is a promise, flyers confirm.
    expect(turnaroundFor({ categoryId: "cards", slug: "business-cards" }))
      .toEqual({ text: "24–48 ساعة", preliminary: false });
    expect(turnaroundFor({ categoryId: "flyers-brochures", slug: "flyers" }).text)
      .toBe("الميعاد بنأكده معاك");
  });
  it("add-on delta states its unit and offline bar never mentions payment", () => {
    expect(read("src/components/v2/choices.tsx")).toContain("تقريبي، وبيتحسب على إجمالي الطلب كله");
    const status = read("src/components/app-status.tsx");
    expect(status).toContain("النت فصل");
    expect(status).not.toContain("حالة الطلب والدفع");
  });
  it("mobile menu is complete and track appears once in the header nav", () => {
    const store = read("src/components/v2/storefront.tsx");
    for (const href of ["/track", "/policies", "/contact", "/about"])
      expect(store).toContain(`href="${href}"`);
    // Once in the header nav (the footer repeats it as a help link).
    const header = store.slice(store.indexOf("export function Header"), store.indexOf("export function Footer"));
    expect(header).toContain('href={en ? "/en/guide" : "/guide"}');
    // A full page load: a tracker opened on a public page never comes along.
    expect(header.match(/<a href="\/track">/g)).toHaveLength(1);
    expect(store).not.toMatch(/<Link href="\/track">/);
  });
  it("global 404 is Arabic and branded", () => {
    const page = read("src/app/global-not-found.tsx");
    expect(page).toContain("الصفحة مش موجودة");
    expect(page).toContain('lang="ar"');
    expect(read("next.config.ts")).toContain("globalNotFound: true");
  });
});
