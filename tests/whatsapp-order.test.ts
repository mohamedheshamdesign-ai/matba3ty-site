import { expect, test } from "vitest";
import { buildWhatsAppOrderMessage, whatsappOrderUrl } from "../src/lib/whatsapp-order";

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
