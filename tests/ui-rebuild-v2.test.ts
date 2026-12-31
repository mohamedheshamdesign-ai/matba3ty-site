import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

// Normalise CRLF/CR so assertions are OS-independent (Windows checkouts
// use CRLF; audit 2026-12-25: 525 pass / 1 fail from a literal \n).
const read = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8").replace(/\r\n?/g, "\n");
const storefront = read("src/components/v2/storefront.tsx");
const product = read("src/components/v2/product.tsx");
const choices = read("src/components/v2/choices.tsx");
const css = read("src/app/v2.css");

describe("ui rebuild v2: WhatsApp recording at every entry point", () => {
  it("product order buttons share one recorded link with the full lead", () => {
    // One confirm link (panel + sticky bar) and the "other specs" link; both
    // go through WhatsAppLeadLink, which records before wa.me opens.
    expect(product.match(/<WhatsAppLeadLink/g)).toHaveLength(2);
    expect(product).not.toContain("wa.me");
    expect(product).toContain("lead={orderLead}");
    expect(product).toContain("shownPrice: price");
    expect(product).toContain("preliminaryPrice: price !== null && preliminary");
    expect(product).toContain("lines: quoteMode ? undefined");
    expect(product).toContain("notes: `التصميم: ${designLine(designText(design), designs)}`");
    expect(product).toContain("orderLead = (designs = sentFiles)");
    // Owner edit 2026-12-23: the multi-product block is removed; cart and
    // WhatsApp actions stay in the price panel. Upload came back on 2026-12-29
    // (fix program P1) as one optional control beside «عندي تصميم جاهز».
    expect(product).not.toContain("عايز تطلب أكتر من منتج مع بعض؟");
    expect(product).not.toContain("ارفع تصميمك");
    expect(product).toContain("أضف إلى السلة");
    expect(product).toContain("أكد على واتساب");
  });

  it("shell, home, listing, quote, cart, tracking, contact, policies, EN and 404 record", () => {
    expect(storefront).toContain('origin: "floating"');
    expect(storefront).toContain('origin: "contact"');
    expect(storefront).toContain('origin: "home"');
    expect(read("src/components/v2/cart-page.tsx")).toContain('origin: "cart"');
    expect(read("src/components/v2/cart-page.tsx")).toContain("customerName: customer.name");
    expect(read("src/components/quote-request.tsx")).toContain('origin: "quote"');
    expect(read("src/components/quote-request.tsx")).toContain("customerName: contact.name");
    for (const page of [
      "src/app/(ar)/contact/page.tsx",
      "src/app/(ar)/policies/page.tsx",
      "src/app/(en)/en/products/[slug]/page.tsx",
      "src/app/global-not-found.tsx",
    ]) {
      expect(read(page)).toContain("WhatsAppLeadLink");
    }
    // No customer page builds its own wa.me link: whatsappUrl builds it and
    // WhatsAppLeadLink records the click before it opens.
    for (const path of [
      "src/components/v2/storefront.tsx",
      "src/components/v2/product.tsx",
      "src/components/v2/cart-page.tsx",
      "src/components/quote-request.tsx",
      "src/components/tracking.tsx",
      "src/app/(ar)/contact/page.tsx",
      "src/app/(ar)/policies/page.tsx",
      "src/app/(ar)/not-found.tsx",
      "src/app/(ar)/products/[slug]/page.tsx",
      "src/app/(en)/en/products/[slug]/page.tsx",
      "src/app/global-not-found.tsx",
    ]) {
      expect(read(path), path).not.toContain("wa.me/");
      expect(read(path), path).toContain("WhatsAppLeadLink");
    }
  });

  it("design answer rides in the WhatsApp message, not a generic question", () => {
    expect(choices).toContain("عندي تصميم جاهز");
    expect(choices).toContain("محتاج مساعدة في التصميم");
    expect(product).toContain("design: designText(design)");
    expect(read("src/components/quote-request.tsx")).toContain("DesignQuestion");
  });
});

describe("ui rebuild v2: honest price and one clear path", () => {
  it("card starting price is one line, per-piece price is on the product page", () => {
    expect(storefront).toContain("ابتداءً من");
    expect(storefront).not.toContain("سعر مبدئي يُأكد على واتساب");
    expect(product).toContain("<bdi>{egp(price / quantity)}</bdi> لل{unit}");
    expect(storefront).toContain("turnaround.text");
  });

  it("quantity table shows real per-piece saving, never a marketing number", () => {
    expect(product).toContain('سعر القطعة بيقل كل ما الكمية تكبر');
    expect(product).toContain("combinationPriceFor");
  });

  it("no cart-as-checkout, payment or COD promise in the new UI", () => {
    for (const source of [storefront, product]) {
      expect(source).not.toContain("الدفع عند الاستلام متاح");
      expect(source).not.toContain("ادفع أونلاين");
    }
    expect(storefront).toContain("visibleHomeFaq(content?.faq, slice.anchors, catalog.settings.paymentNote)");
    // How to pay is said once, in the owner's words or as «agreed on WhatsApp».
    expect(read("src/lib/trust.ts")).toContain("بنتفق معاك على طريقة الدفع على واتساب");
    expect(product).toContain("<PayAndDeliver");
  });

  it("home is single-purpose sections without repeating the catalog", () => {
    for (const marker of [
      "hero-band", "trust-strip", "اتصفح حسب التصنيف",
      "منتجات مختارة", "content?.sectorsTitle || SECTORS_TITLE", "أسئلة شائعة",
      "مش لاقي طلبك، أو محتاج تصميم؟",
    ]) {
      expect(storefront).toContain(marker);
    }
    expect(storefront).not.toContain("showAll");
    expect(storefront).not.toContain("إزاي تطلب في 3 خطوات");
    expect(storefront).not.toContain("اختار المواصفات وشوف التكلفة المبدئية");
  });
});

describe("ui rebuild v2: design tokens and dashboard shape", () => {
  it("identity colours keep their roles", () => {
    expect(css).toContain("--navy-800: #172039");
    // Owner rule: navy and white lead, never gold and no second accent.
    expect(css).toContain("--accent: #172039");
    expect(css).not.toMatch(/ffcd38|ae007d|--gold|--magenta|--lime/i);
    expect(css).toContain(".button {\n  display: inline-flex;");
  });

  it("dashboard navigation is eight plain places, nothing behind متقدم", () => {
    const admin = read("src/components/admin.tsx");
    for (const group of ["الرئيسية", "الطلبات", "العملاء", "المنتجات", "العروض", "شكل المتجر", "الفلوس", "الإعدادات"])
      expect(admin).toContain(`{ label: "${group}", icon:`);
    expect(admin).not.toContain('className="admin-advanced"');
  });

  it("touch targets and focus meet the spec", () => {
    expect(css).toContain("min-height: 52px");
    expect(css).toContain(":focus-visible { outline: 3px solid #00788d; outline-offset: 2px;");
    expect(css).toContain("prefers-reduced-motion");
  });
});
