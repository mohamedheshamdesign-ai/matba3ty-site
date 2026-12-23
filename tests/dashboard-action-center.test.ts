import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const admin = read("src/components/admin.tsx");
const queue = read("src/components/work-queue.tsx");
const price = read("src/components/price-center.tsx");
const css = read("src/app/v2.css");

describe("dashboard action center round", () => {
  it("overview leads with what needs action now", () => {
    expect(queue).toContain("إيه اللي محتاجك دلوقتي؟");
    expect(queue).toContain("طلبات واتساب جديدة");
    expect(queue).toContain("عروض بانتظار التسعير");
    expect(admin.indexOf("<WorkQueue")).toBeLessThan(admin.indexOf("<PriceCenter"));
  });
  it("orders and WhatsApp leads are clean cards, production folded", () => {
    expect(admin).toContain('className="lead-cards"');
    expect(admin).toContain('className="order-cards"');
    expect(admin).toContain("تفاصيل الإنتاج والطباعة");
    expect(admin).toContain("تفاصيل الطلب والمصدر");
  });
  it("price approval is one by one with clear progress", () => {
    expect(price).toContain("راجع واحد واحد");
    expect(price).toContain("راجعت {doneCount} من {items.length}");
    expect(price).toContain('role="progressbar"');
    expect(price).toContain("تمام، اللي بعده");
  });
  it("floating WhatsApp never covers the cart; cart button stays one line", () => {
    expect(css).toContain("body:has(.cart-page) .floating-whatsapp { display: none; }");
    expect(css).toMatch(/\.cart-order \{[^}]*white-space: nowrap/);
    expect(css).toContain("padding-bottom: 104px");
  });
});
