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
