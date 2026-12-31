import type { CartSummary } from "./cart-summary";
import { addMoney } from "./money";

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
/** The only place a customer WhatsApp link is built. */
export function whatsappUrl(whatsapp: string, text = ""): string {
  return `https://wa.me/${whatsapp}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}
export function whatsappOrderUrl(whatsapp: string, order: WhatsAppOrderDetails): string {
  return whatsappUrl(whatsapp, buildWhatsAppOrderMessage(order));
}

export interface WhatsAppCustomer {
  name?: string;
  phone?: string;
  governorate?: string;
  address?: string;
  notes?: string;
}

/** Customer block shared by single-product and cart messages. Only lines
 * the customer actually filled in are sent — never empty placeholders. */
export function customerLines(customer?: WhatsAppCustomer): string[] {
  if (!customer) return [];
  const lines: string[] = [];
  if (customer.name?.trim()) lines.push(`• الاسم: ${customer.name.trim()}`);
  if (customer.phone?.trim()) lines.push(`• الموبايل: ${customer.phone.trim()}`);
  const address = [customer.governorate?.trim(), customer.address?.trim()]
    .filter(Boolean).join(" — ");
  if (address) lines.push(`• عنوان التسليم: ${address}`);
  if (customer.notes?.trim()) lines.push(`• ملاحظات: ${customer.notes.trim()}`);
  return lines.length ? ["", "*بياناتي:*", ...lines] : [];
}

export interface WhatsAppProductOrder {
  productName: string;
  options?: string;
  quantity?: number;
  quantityLabel?: string;
  price?: number | null;
  /** «يبدأ من 1200 جنيه للوحدة 80×200 سم», when only a starting price is shown. */
  priceFrom?: string;
  /** True while owner prices are unverified: say so honestly. */
  preliminary?: boolean;
  sourceRef?: string;
  customer?: WhatsAppCustomer;
  /** The customer's answer to «التصميم جاهز؟». */
  design?: string;
  /** The server's total with the code and the delivery, when known. */
  summary?: CartSummary;
}

/** The closing amounts: only the print when nothing else is known, or every
 * part that makes up the total. */
function amounts(print: number, preliminary: boolean | undefined, summary: CartSummary | undefined, note = ""): string[] {
  const coupon = summary?.coupon && !summary.coupon.problem ? summary.coupon : undefined;
  const shipping = summary?.shipping;
  const known = coupon || shipping ? summary : undefined;
  return [
    ...(known ? [`المطبوعات: ${egp(known.subtotal)}`] : []),
    ...(coupon ? [`كود الخصم ${coupon.code}${coupon.percent ? ` (${coupon.percent}٪)` : ""}: خصم ${egp(coupon.discount)}`] : []),
    ...(shipping ? [`الشحن (${shipping.name}): ${Number(shipping.fee) > 0 ? egp(shipping.fee) : "مجاني"}`] : []),
    `*${preliminary ? "الإجمالي المبدئي" : "الإجمالي"} ${shipping ? "شامل الشحن" : "قبل الشحن"}:* ${egp(known ? known.total : String(print))}${note}`,
  ];
}

/** What is still open. A price whose every part is approved is not asked about
 * again. */
const closing = (priceSettled: boolean) =>
  `برجاء تأكيد ${priceSettled ? "" : "السعر النهائي و"}طريقة الدفع وموعد التسليم.`;

/** Ready WhatsApp order message for a detailed-price product (UX-01):
 * product, chosen options, quantity and the shown price. */
export const DESIGN_PLACEHOLDER = "التصميم: عندي تصميم جاهز / محتاج مساعدة في التصميم (هختار اللي يناسبني هنا).";

/** What one of the amount is called: receipt books are counted in books. */
export const countUnit = (options?: string | null) => /\d دفتر/.test(options ?? "") ? "دفتر" : "قطعة";

/** Customer-friendly name for internal group labels in the message. */
function tidyOption(text: string): string {
  return text.replace(/وش\s*\/\s*وش وضهر\s*:/g, "الطباعة:").trim();
}

/** Two names for the same choice, so an old description beside the customer's
 * own pick is recognised as a second answer to it. */
const sameChoice: [string, RegExp][] = [
  ["paper", /^(نوع الورق|ورق الكروت|خامة الطباعة)/], ["size", /^(المقاس|مقاس الوجه)/], ["quantity", /^(الكمية|عدد الدفاتر)/],
  ["sides", /^(الطباعة|شكل الطباعة)/], ["cover", /^(الحماية|طبقة الحماية)/],
  ["sticker", /^(خامة الاستيكر|نوع الإستكر|نوع الفينيل)/], ["pages", /^عدد الصفح/],
];
const choiceOf = (option: string) => sameChoice.find(([, name]) => name.test(option))?.[0] ??
  (option.includes(":") ? option.split(":")[0].trim() : option);
/** One value for each choice: what the customer picked leads the list, and a
 * second value for it is never printed. */
function oneValueEach(options: string[]): string[] {
  const seen = new Set<string>();
  return options.filter((option) => { const choice = choiceOf(option); return !seen.has(choice) && !!seen.add(choice); });
}

export function buildWhatsAppProductMessage(order: WhatsAppProductOrder): string {
  const parts = ["أهلًا مطبعتي 👋", "", `محتاج أطلب *${order.productName}*.`];
  // A description with no number in it is not a quantity.
  const label = /[0-9٠-٩]/.test(order.quantityLabel ?? "") ? order.quantityLabel : "";
  const quantityText = label || (order.quantity ? `${order.quantity} قطعة` : "");
  const quantityDigits = quantityText.replace(/[^0-9٠-٩]/g, "");
  const options = oneValueEach((order.options ?? "")
    .split(" · ")
    .map(tidyOption)
    .filter(Boolean))
    // the quantity gets its own line, so drop a duplicate quantity option
    .filter((opt) => !(quantityDigits && opt.replace(/[^0-9٠-٩]/g, "") === quantityDigits && /قطعة|الكمية|^[0-9٠-٩\s,]+$/.test(opt)));
  if (options.length || quantityText) {
    parts.push("", "*مواصفات الطلب:*");
    for (const opt of options) parts.push(`• ${opt}`);
    if (quantityText && !options.some((opt) => choiceOf(opt) === "quantity")) parts.push(`• الكمية: ${quantityText}`);
  }
  parts.push("");
  if (order.price !== null && order.price !== undefined && Number.isFinite(order.price))
    parts.push(...amounts(order.price, order.preliminary, order.summary));
  else parts.push(`*السعر:* ${order.priceFrom ? `${order.priceFrom}، و` : ""}محتاج تأكيد على واتساب`);
  parts.push(order.design?.trim() ? `التصميم: ${order.design.trim()}.` : DESIGN_PLACEHOLDER);
  parts.push(...customerLines(order.customer));
  parts.push("", closing(typeof order.price === "number" && Number.isFinite(order.price) && !order.preliminary));
  if (order.sourceRef) parts.push("", `المصدر: ${order.sourceRef}`);
  return parts.join("\n");
}

export function whatsappProductUrl(whatsapp: string, order: WhatsAppProductOrder): string {
  return whatsappUrl(whatsapp, buildWhatsAppProductMessage(order));
}

export interface WhatsAppCartLine {
  productName: string;
  options?: string;
  quantity: number;
  /** Line total in EGP; null for quote-priced lines. */
  price: number | null;
  /** Per-line preliminary state: an approved base line (cards/flyers
   * 100) stays exact even when the rest of the cart is preliminary. */
  preliminary?: boolean;
  design?: string;
  /** A season offer: its options say how many of each product are in it. */
  offer?: boolean;
}
export interface WhatsAppCartOrder {
  lines: WhatsAppCartLine[];
  preliminary?: boolean;
  customer?: WhatsAppCustomer;
  sourceRef?: string;
  /** The server's total with the code and the delivery, when known. */
  summary?: CartSummary;
}

/** One WhatsApp message for a whole cart: every item with its choices,
 * quantity and line price, the honest total, then the customer block. */
export function buildWhatsAppCartMessage(order: WhatsAppCartOrder): string {
  const parts = ["أهلًا مطبعتي 👋", "", `عايز أطلب ${order.lines.length} ${order.lines.length === 1 ? "منتج" : "منتجات"}:`];
  let total = 0;
  let hasQuote = false;
  order.lines.forEach((line, index) => {
    parts.push("", `*${index + 1}. ${line.productName}*`);
    const options = oneValueEach((line.options ?? "").split(" · ").map(tidyOption).filter(Boolean))
      .filter((opt) => line.offer || !(opt.replace(/[^0-9٠-٩]/g, "") === String(line.quantity) && /قطعة|الكمية|^[0-9٠-٩\s,]+$/.test(opt)));
    for (const opt of options) parts.push(`• ${opt}`);
    if (!line.offer && !options.some((opt) => choiceOf(opt) === "quantity")) parts.push(`• الكمية: ${line.quantity} قطعة`);
    if (line.design?.trim()) parts.push(`• التصميم: ${line.design.trim()}`);
    if (line.price !== null && Number.isFinite(line.price) && line.price > 0) {
      total = addMoney(total, line.price) ?? total;
      const linePreliminary = line.preliminary ?? order.preliminary;
      parts.push(`• ${linePreliminary ? "سعر البند المبدئي" : "سعر البند"}: ${egp(String(line.price))}`);
    } else {
      hasQuote = true;
      parts.push("• السعر: اطلب عرض سعر — محتاج تأكيد على واتساب");
    }
  });
  parts.push("");
  const anyPreliminary = order.lines.some((line) => line.preliminary !== undefined)
    ? order.lines.some((line) => line.preliminary && line.price !== null && line.price > 0)
    : order.preliminary;
  if (total > 0)
    parts.push(...amounts(total, anyPreliminary, order.summary, hasQuote ? " (من غير البنود اللي سعرها بيتأكد)" : ""));
  else parts.push("*الإجمالي:* محتاج تأكيد على واتساب");
  parts.push(...customerLines(order.customer));
  parts.push("", closing(total > 0 && !hasQuote && !anyPreliminary));
  if (order.sourceRef) parts.push("", `المصدر: ${order.sourceRef}`);
  return parts.join("\n");
}

export function whatsappCartUrl(whatsapp: string, order: WhatsAppCartOrder): string {
  return whatsappUrl(whatsapp, buildWhatsAppCartMessage(order));
}
