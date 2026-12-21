// Builds the customer WhatsApp confirmation message for a saved order.
// Pure helper so it can be unit tested with fake data.
export interface WhatsAppOrderLine {
  productName: string;
  options: string;
  quantity: number;
  price: string;
  /** Staff-facing technical mapping summary; shown once at the very end. */
  technicalOptions?: string;
}
export interface WhatsAppOrderDetails {
  number: string;
  lines: WhatsAppOrderLine[];
  subtotal: string;
  shipping: string;
  shippingName: string;
  discount?: string;
  total: string;
  customer: { name: string; phone: string; address: string };
  sourceRef?: string;
}
// Pounds only in customer-facing text: drop trailing decimal zeros.
const egp = (value: string) => `${value.replace(/\.(\d*?)0+$/, ".$1").replace(/\.$/, "")} جنيه`;
export function buildWhatsAppOrderMessage(order: WhatsAppOrderDetails): string {
  const lines = order.lines.map((line, index) =>
    `${index + 1}. ${line.productName} — ${line.options} — الكمية ${line.quantity} — ${egp(line.price)}`);
  const parts = [
    "أهلاً مطبعتي، عايز أكد الطلب ده:",
    `رقم الطلب: ${order.number}`,
    "",
    ...lines,
    "",
    `المطبوعات: ${egp(order.subtotal)}`,
  ];
  if (order.discount && Number(order.discount) > 0)
    parts.push(`الخصم: ${egp(order.discount)}`);
  parts.push(
    `الشحن (${order.shippingName}): ${egp(order.shipping)}`,
    `الإجمالي: ${egp(order.total)}`,
    "",
    `الاسم: ${order.customer.name}`,
    `الموبايل: ${order.customer.phone}`,
    `العنوان: ${order.shippingName} — ${order.customer.address}`,
  );
  // Customer choices already lead each line; the technical mapping goes in
  // one final line so customer service can execute without re-asking.
  if (order.sourceRef) parts.push("", `المصدر: ${order.sourceRef}`);
  const technical = order.lines
    .map((line, index) => ({ index, text: line.technicalOptions?.trim() }))
    .filter((entry) => entry.text);
  if (technical.length)
    parts.push(
      "",
      `فني: ${technical
        .map((entry) =>
          technical.length > 1 ? `${entry.index + 1}) ${entry.text}` : entry.text,
        )
        .join(" · ")}`,
    );
  return parts.join("\n");
}
export function whatsappOrderUrl(whatsapp: string, order: WhatsAppOrderDetails): string {
  return `https://wa.me/${whatsapp}?text=${encodeURIComponent(buildWhatsAppOrderMessage(order))}`;
}

export interface WhatsAppProductOrder {
  productName: string;
  options?: string;
  quantity?: number;
  quantityLabel?: string;
  price?: number | null;
  /** True while owner prices are unverified: say so honestly. */
  preliminary?: boolean;
  sourceRef?: string;
}

/** Ready WhatsApp order message for a detailed-price product (UX-01):
 * product, chosen options, quantity and the shown price. */
export const DESIGN_PLACEHOLDER = "التصميم: عندي تصميم جاهز / محتاج مساعدة في التصميم (هختار اللي يناسبني هنا).";

/** Customer-friendly name for internal group labels in the message. */
function tidyOption(text: string): string {
  return text.replace(/وش\s*\/\s*وش وضهر\s*:/g, "الطباعة:").trim();
}

export function buildWhatsAppProductMessage(order: WhatsAppProductOrder): string {
  const parts = ["أهلًا مطبعتي 👋", "", `محتاج أطلب *${order.productName}*.`];
  const quantityText = order.quantityLabel || (order.quantity ? `${order.quantity} قطعة` : "");
  const quantityDigits = quantityText.replace(/[^0-9٠-٩]/g, "");
  const options = (order.options ?? "")
    .split(" · ")
    .map(tidyOption)
    .filter(Boolean)
    // the quantity gets its own line, so drop a duplicate quantity option
    .filter((opt) => !(quantityDigits && opt.replace(/[^0-9٠-٩]/g, "") === quantityDigits && /قطعة|الكمية|^[0-9٠-٩\s,]+$/.test(opt)));
  if (options.length || quantityText) {
    parts.push("", "*مواصفات الطلب:*");
    for (const opt of options) parts.push(`• ${opt}`);
    if (quantityText) parts.push(`• الكمية: ${quantityText}`);
  }
  parts.push("");
  if (order.price !== null && order.price !== undefined && Number.isFinite(order.price))
    parts.push(`*${order.preliminary ? "الإجمالي المبدئي" : "الإجمالي"}:* ${egp(String(order.price))}`);
  else parts.push("*السعر:* محتاج تأكيد على واتساب");
  parts.push(DESIGN_PLACEHOLDER);
  parts.push("", "برجاء تأكيد السعر النهائي وطريقة الدفع وموعد التسليم.");
  if (order.sourceRef) parts.push("", `المصدر: ${order.sourceRef}`);
  return parts.join("\n");
}

export function whatsappProductUrl(whatsapp: string, order: WhatsAppProductOrder): string {
  return `https://wa.me/${whatsapp}?text=${encodeURIComponent(buildWhatsAppProductMessage(order))}`;
}
