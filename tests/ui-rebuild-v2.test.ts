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
  it("product primary, sticky bar and escape link all record the full lead", () => {
    // One recordOrder() carries product/choices/quantity/price/design and
    // is wired to the primary button, sticky bar and escape link in both
    // the detailed and the inquiry builders.
    expect(product.match(/onClick=\{recordOrder\}/g)?.length).toBeGreaterThanOrEqual(4);
    expect(product.match(/onOrderClick=\{recordOrder\}/g)).toHaveLength(2);
    expect(product).toContain("shownPrice: displayPrice");
    expect(product).toContain("preliminaryPrice: priceIsPreliminary({");
    expect(product).toContain('notes: designNote(design, "")');
    // Owner edit 2026-12-23: the multi-product/upload block is removed;
    // cart + WhatsApp actions stay in the price panel.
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
    // No wa.me link in the new UI bypasses recording.
    for (const source of [storefront, product]) {
      const waLinks = source.match(/wa\.me/g) ?? [];
      const records = source.match(/recordWhatsAppClick|recordOrder/g) ?? [];
      expect(records.length).toBeGreaterThan(waLinks.length);
    }
  });

  it("design answer rides in the WhatsApp message, not a generic question", () => {
    expect(choices).toContain("عندي تصميم جاهز");
    expect(choices).toContain("محتاج مساعدة في التصميم");
    expect(product).toContain("`التصميم: ${answer}.`");
    expect(read("src/components/quote-request.tsx")).toContain("DesignQuestion");
  });
});

describe("ui rebuild v2: honest price and one clear path", () => {
  it("card starting price carries basis and per-piece, no repeated preliminary line", () => {
    expect(storefront).toContain("ابتداءً من");
    expect(storefront).not.toContain("سعر مبدئي يُأكد على واتساب");
    expect(storefront).toContain("لقطعة".replace("لقطعة", "للقطعة"));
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
    expect(storefront).toContain("visibleHomeFaq(content?.faq, {");
    expect(read("src/lib/home-faq.ts")).toContain("مفيش دفع أونلاين");
    expect(product).toContain("مفيش دفع أونلاين أو دفع عند الاستلام");
  });

  it("home is single-purpose sections without repeating the catalog", () => {
    for (const marker of [
      "hero-band", "trust-strip", "اتصفح حسب التصنيف",
      "منتجات مختارة", "بتطبع لمين؟", "التصميم مش هيعطّلك", "أسئلة شائعة",
      "مش لاقي اللي بتدور عليه؟",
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
    expect(css).toContain("--magenta-600: #ae007d");
    expect(css).toContain("--gold-500: #ffcd38");
    // Magenta is the primary action only; gold is never body text on light.
    expect(css).toContain(".button {\n  display: inline-flex;");
    expect(css).not.toMatch(/\.button \{[^}]*background: var\(--gold/);
  });

  it("dashboard navigation is four calm groups, nothing behind متقدم", () => {
    const admin = read("src/components/admin.tsx");
    for (const group of ["شغل كل يوم", "المنتجات والأسعار", "الإنتاج والتسليم", "المتجر والحسابات"])
      expect(admin).toContain(group);
    expect(admin).not.toContain('className="admin-advanced"');
    // Product editor stays 3 steps with no specs step.
    const manager = read("src/components/product-manager.tsx");
    expect(manager).toContain('const steps = ["المنتج والصور", "اختيارات العميل", "التسعير والنشر"]');
  });

  it("touch targets and focus meet the spec", () => {
    expect(css).toContain("min-height: 52px");
    expect(css).toContain(":focus-visible { outline: 3px solid #00788d; outline-offset: 2px;");
    expect(css).toContain("prefers-reduced-motion");
  });
});
