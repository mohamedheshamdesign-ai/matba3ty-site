import { describe, expect, it } from "vitest";
import {
  buildWhatsAppCartMessage,
  buildWhatsAppProductMessage,
} from "../src/lib/whatsapp-order";

describe("WhatsApp cart message", () => {
  it("lists every item, honest preliminary total and customer address", () => {
    const message = buildWhatsAppCartMessage({
      preliminary: true,
      customer: {
        name: "عميل تجريبي",
        phone: "01000000000",
        governorate: "الجيزة",
        address: "مدينة نصر، شارع تجريبي",
      },
      lines: [
        { productName: "كروت شخصية", options: "نوع الورق: 350 جرام · وش وضهر", quantity: 100, price: 150, design: "عندي تصميم جاهز" },
        { productName: "استيكرات", options: "مقاس: 5×5", quantity: 200, price: 300 },
      ],
    });
    expect(message).toContain("*1. كروت شخصية*");
    expect(message).toContain("*2. استيكرات*");
    expect(message).toContain("الكمية: 100 قطعة");
    expect(message).toContain("*الإجمالي المبدئي قبل الشحن:* 450 جنيه");
    expect(message).toContain("عنوان التسليم: الجيزة — مدينة نصر، شارع تجريبي");
    expect(message).toContain("الموبايل: 01000000000");
  });

  it("never totals a quote-priced line as zero", () => {
    const message = buildWhatsAppCartMessage({
      lines: [
        { productName: "كروت", quantity: 100, price: 150 },
        { productName: "رول أب", quantity: 1, price: null },
      ],
    });
    expect(message).toContain("السعر: اطلب عرض سعر — محتاج تأكيد على واتساب");
    expect(message).toContain("من غير البنود اللي سعرها بيتأكد");
    expect(message).not.toContain("بياناتي");
  });

  it("single-product message carries filled customer details only", () => {
    const message = buildWhatsAppProductMessage({
      productName: "كروت شخصية",
      quantity: 100,
      price: 150,
      preliminary: true,
      customer: { name: "عميل تجريبي", governorate: "القاهرة", address: "حي تجريبي" },
    });
    expect(message).toContain("الاسم: عميل تجريبي");
    expect(message).toContain("عنوان التسليم: القاهرة — حي تجريبي");
    expect(message).not.toContain("الموبايل:");
  });
});

describe("phase1 cart quantity dedupe", () => {
  it("prints quantity exactly once per line", () => {
    const msg = buildWhatsAppCartMessage({ lines: [{ productName: "كروت", options: "وش واحد · الكمية: 500", quantity: 500, price: 450 }] });
    expect(msg.match(/الكمية/g)).toHaveLength(1);
  });
});
