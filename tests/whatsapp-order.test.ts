import { expect, test } from "vitest";
import { startingPriceInfo, shortBasis } from "../src/lib/discovery";
import { buildWhatsAppCartMessage, buildWhatsAppOrderMessage, buildWhatsAppProductMessage, countUnit, whatsappOrderUrl } from "../src/lib/whatsapp-order";

const order = {
  number: "MT-FAKE123456",
  lines: [
    { productName: "كروت شخصية", options: "9×5 سم · كوشيه 350 · وش وضهر", quantity: 500, price: "750" },
    { productName: "فلاير", options: "A5 · كوشيه 150 · وش واحد", quantity: 1000, price: "900" },
  ],
  subtotal: "1650",
  shipping: "60",
  shippingName: "القاهرة",
  discount: "0",
  total: "1710",
  customer: { name: "عميل تجريبي", phone: "01000000000", address: "شارع تجريبي 1، مدينة نصر" },
};

test("builds the Arabic WhatsApp order message", () => {
  expect(buildWhatsAppOrderMessage(order)).toBe([
    "أهلاً مطبعتي، عايز أكد الطلب ده:",
    "رقم الطلب: MT-FAKE123456",
    "",
    "1. كروت شخصية — 9×5 سم · كوشيه 350 · وش وضهر — الكمية 500 — 750 جنيه",
    "2. فلاير — A5 · كوشيه 150 · وش واحد — الكمية 1000 — 900 جنيه",
    "",
    "المطبوعات: 1650 جنيه",
    "الشحن (القاهرة): 60 جنيه",
    "الإجمالي: 1710 جنيه",
    "",
    "الاسم: عميل تجريبي",
    "الموبايل: 01000000000",
    "العنوان: القاهرة — شارع تجريبي 1، مدينة نصر",
  ].join("\n"));
});

test("builds an encoded wa.me link", () => {
  const url = whatsappOrderUrl("201515775759", order);
  expect(url.startsWith("https://wa.me/201515775759?text=")).toBe(true);
  expect(decodeURIComponent(url.split("?text=")[1])).toContain("رقم الطلب: MT-FAKE123456");
});

test("never prints two values for the same choice", () => {
  const old = "الألوان 1 لون · المقاس A4 · الكمية 2000 · خامة الطباعة 80 جرام";
  const product = buildWhatsAppProductMessage({
    productName: "ليترهيد", options: `المقاس: A5 · نوع الورق: 100 جرام · وش / وش وضهر: وش واحد · الكمية: 100 · ${old}`, quantityLabel: old, price: 280,
  });
  const cart = buildWhatsAppCartMessage({ lines: [{ productName: "ليترهيد", options: `المقاس: A5 · نوع الورق: 100 جرام · الكمية: 100 · ${old}`, quantity: 100, price: 280 }] });
  for (const text of [product, cart]) {
    expect(text).toContain("المقاس: A5"); expect(text).toContain("نوع الورق: 100 جرام");
    expect(text).not.toMatch(/A4|80 جرام|2000/);
    expect(text.match(/الكمية/g)).toHaveLength(1);
  }
});
test("keeps every different choice, and a pack that is the only thing said", () => {
  const text = buildWhatsAppProductMessage({ productName: "رول أب", options: "المقاس: 80 × 200 سم · الحماية: سيلوفان مط · الطباعة: وش واحد · كود لون", quantity: 2, price: 300 });
  for (const part of ["80 × 200", "سيلوفان مط", "وش واحد", "كود لون", "الكمية: 2 قطعة"]) expect(text).toContain(part);
  expect(buildWhatsAppProductMessage({ productName: "كروت", options: "باقة 250", quantityLabel: "250 كارت", price: 300 })).toContain("الكمية: 250 كارت");
});

test("receipt books are counted in books, once", () => {
  const options = "نوع الدفتر: أصل فقط · المقاس: A5 (20 × 15 سم) · عدد الدفاتر: 20 دفتر";
  expect(countUnit(options)).toBe("دفتر");
  expect(countUnit("المقاس: A5 · الكمية: 100 قطعة")).toBe("قطعة");
  expect(countUnit(undefined)).toBe("قطعة");
  const one = buildWhatsAppProductMessage({ productName: "دفتر فواتير", options, quantity: 20, price: 500 });
  const cart = buildWhatsAppCartMessage({ lines: [{ productName: "دفتر فواتير", options, quantity: 20, price: 500 }] });
  for (const message of [one, cart]) {
    expect(message).toContain("• عدد الدفاتر: 20 دفتر");
    expect(message).not.toContain("قطعة");
  }
  const start = startingPriceInfo({
    customerChoices: [{ id: "quantity-books", name: "عدد الدفاتر", values: [{ id: "books-20", label: "20 دفتر", quantity: 20 }] }],
    combinationPrices: [{ price: "500", selections: [{ groupId: "quantity-books", valueId: "books-20" }] }],
  } as never);
  expect(shortBasis(start?.basis)).toBe("20 دفتر");
});
