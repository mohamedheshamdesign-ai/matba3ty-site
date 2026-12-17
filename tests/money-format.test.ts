import { expect, test } from "vitest";
import { egp } from "../src/lib/client";
import { buildWhatsAppOrderMessage } from "../src/lib/whatsapp-order";

// Money is shown in Egyptian pounds only: Latin digits, no piastres,
// no trailing decimal zeros.
test("egp formats pounds without trailing zeros", () => {
  expect(egp("148.00")).toContain("148");
  expect(egp("148.00")).not.toContain(".00");
  expect(egp("148.50")).toContain("148.5");
  expect(egp(1000)).toContain("1,000");
  expect(egp("148")).not.toMatch(/[٠-٩]/);
});

test("whatsapp message drops trailing decimal zeros", () => {
  const message = buildWhatsAppOrderMessage({
    number: "MT-FAKE123456",
    lines: [{ productName: "كروت", options: "وش واحد", quantity: 100, price: "148.00" }],
    subtotal: "148.00",
    shipping: "50.00",
    shippingName: "القاهرة",
    total: "198.00",
    customer: { name: "عميل تجريبي", phone: "01000000000", address: "شارع تجريبي" },
  });
  expect(message).toContain("148 جنيه");
  expect(message).toContain("الإجمالي: 198 جنيه");
  expect(message).not.toContain(".00");
});
