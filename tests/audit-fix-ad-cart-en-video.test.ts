import { describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import {
  buildWhatsAppCartMessage,
  buildWhatsAppProductMessage,
} from "../src/lib/whatsapp-order";

const read = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// Launch audit A(partial)+D, owner overrides: preliminary label only in
// cart + WhatsApp, turnaround only on the card outside the product page,
// English pages honestly bounded, no dead video player.
describe("cart WhatsApp preliminary status (A)", () => {
  it("approved base line stays exact, other line preliminary, total before shipping", () => {
    const message = buildWhatsAppCartMessage({
      lines: [
        { productName: "كروت شخصية", quantity: 100, price: 200, preliminary: false },
        { productName: "استيكرات", quantity: 200, price: 300, preliminary: true },
        { productName: "رول أب", quantity: 1, price: null },
      ],
    });
    expect(message).toContain("• سعر البند: 200 جنيه");
    expect(message).toContain("• سعر البند المبدئي: 300 جنيه");
    expect(message).toContain("اطلب عرض سعر — محتاج تأكيد على واتساب");
    expect(message).toContain(
      "*الإجمالي المبدئي قبل الشحن:* 500 جنيه (من غير البنود اللي سعرها بيتأكد)",
    );
    expect(message).not.toContain("*الإجمالي:*");
  });

  it("all-approved cart total is before shipping, never a bare final total", () => {
    const message = buildWhatsAppCartMessage({
      lines: [
        { productName: "فلاير", quantity: 100, price: 250, preliminary: false },
      ],
    });
    expect(message).toContain("*الإجمالي قبل الشحن:* 250 جنيه");
    expect(message).not.toContain("مبدئي");
  });

  it("single-product message total is before shipping", () => {
    const message = buildWhatsAppProductMessage({
      productName: "كروت شخصية",
      quantity: 100,
      price: 200,
      preliminary: false,
    });
    expect(message).toContain("*الإجمالي قبل الشحن:* 200 جنيه");
  });

  it("cart UI labels each line and hides partial totals from the confirm button", () => {
    const cart = read("src/components/v2/cart-page.tsx");
    expect(cart).toContain("مبدئي — يُأكد على واتساب");
    expect(cart).toContain("اطلب عرض سعر — السعر بيتأكد على واتساب");
    expect(cart).toContain("preliminary: linePreliminary(item)");
    expect(cart).toContain("!preliminary && !hasQuote");
    expect(cart).toContain("أكد على واتساب");
  });
});

describe("turnaround only on the card (A, owner override)", () => {
  it("product page never repeats turnaround inside", () => {
    const product = read("src/components/v2/product.tsx");
    expect(product).not.toContain("turnaroundLabel");
    expect(product).not.toContain("مدة التجهيز");
    expect(product).not.toContain("مدة مبدئية");
    // quote-only action is the imperative everywhere on the page
    expect(product).toContain("اطلب عرض سعر");
    expect(product).not.toContain('"طلب عرض سعر"');
  });
});

describe("English pages honestly bounded (D)", () => {
  it("shell labels are English on /en and ordering boundary is stated", () => {
    const storefront = read("src/components/v2/storefront.tsx");
    expect(storefront).toContain(
      "English guide pages — ordering is completed in Arabic on WhatsApp.",
    );
    expect(storefront).toContain('locale={locale}');
    expect(storefront).toContain("Request a quote (Arabic)");
    const en = read("src/app/(en)/en/page.tsx");
    expect(en).toContain("ordering are completed in Arabic");
    expect(en).toContain("no cash on delivery");
    expect(en).toContain("print total before");
    expect(en).not.toContain("final total before confirming");
    const enProduct = read("src/app/(en)/en/products/[slug]/page.tsx");
    expect(enProduct).toContain("Ordering is completed in Arabic");
    const enGuide = read("src/app/(en)/en/guide/page.tsx");
    expect(enGuide).toContain("canonical:'/en/guide'");
    expect(enGuide).toContain("'x-default':'/guide'");
  });
});

describe("guide/product videos (D)", () => {
  it("owned explainer sources exist as valid mp4 payloads decoded at build", () => {
    for (const name of [
      "explainer-how-to-order",
      "explainer-prepare-file",
      "explainer-finishing",
    ]) {
      const b64 = read(`assets/product-videos/${name}.mp4.b64`);
      const head = Buffer.from(b64.replace(/\s/g, "").slice(0, 64), "base64");
      expect(head.subarray(4, 8).toString()).toBe("ftyp");
      expect(existsSync(new URL(`../assets/product-videos/${name}-poster.webp.b64`, import.meta.url))).toBe(true);
    }
    expect(read("scripts/decode-product-images.mjs")).toContain("product-videos");
    expect(read("package.json")).toContain('"prebuild"');
  });

  it("player always offers play while paused and falls back on error", () => {
    const player = read("src/components/product-video.tsx");
    expect(player).toContain("onError={() => setFailed(true)}");
    expect(player).toContain("{!playing && (");
    expect(player).toContain("الفيديو مش متاح دلوقتي");
    // motion stays in its separate section below the gallery
    const storefront = read("src/components/v2/storefront.tsx");
    expect(storefront).toContain('className="product-motion"');
  });
});
