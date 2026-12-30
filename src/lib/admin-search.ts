// One box that finds anything this account already has on its page. It reads
// only what the server sent, so it can never show more than the account may see.
import type { AdminPlace, AdminTab } from "./admin-links";
import { foldSearchText } from "./discovery";
import { readOrderCode } from "./order-code";

export interface AdminHit {
  key: string;
  title: string;
  note?: string;
  /** Where the hit lives; its link never names a customer. */
  place: AdminPlace;
  /** What the page needs to show this record. */
  target?: { id?: string; search?: string };
}
export interface AdminHits { kind: string; hits: AdminHit[]; more: number }

interface Line { productName: string }
export interface AdminSearchData {
  orders: { id: string; number: string; createdAt: string; customer?: { name: string; phone: string }; lines: Line[] }[];
  quotations: { number: string; name: string; phone: string; createdAt: string; items: { title: string }[] }[];
  whatsappLeads: { id: string; code?: string; productName?: string; customerName?: string; customerPhone?: string }[];
  products: { id: string; slug: string; name: string; englishName?: string }[];
  sections: { tab: AdminTab; name: string; hint?: string }[];
}

const perKind = 5;
const digits = (text: string) => foldSearchText(text).replace(/\D/g, "");
/** 010…, +2010… and 002010… are the same phone. */
const phoneDigits = (text: string) => digits(text).replace(/^0*20(?=1\d)/, "0");

export function searchAdmin(data: AdminSearchData, query: string): AdminHits[] {
  const words = foldSearchText(query).split(/\s+/).filter(Boolean);
  if (!words.length || words.join("").length < 2) return [];
  const typedPhone = phoneDigits(query);
  // A phone is typed with spaces or a country code; three digits are too few.
  const asPhone = typedPhone.length >= 4 && /^[\d\s+()-]+$/.test(foldSearchText(query)) ? typedPhone : "";
  const code = readOrderCode(query);
  const finds = (texts: (string | undefined)[], phone = "") => {
    const text = foldSearchText(texts.filter(Boolean).join(" "));
    return words.every((word) => text.includes(word)) || (!!asPhone && phoneDigits(phone).includes(asPhone));
  };
  const group = <T,>(kind: string, rows: readonly T[], match: (row: T) => boolean, hit: (row: T) => AdminHit): AdminHits => {
    const found = rows.filter(match);
    return { kind, hits: found.slice(0, perKind).map(hit), more: Math.max(0, found.length - perKind) };
  };
  const newest = <T extends { createdAt: string }>(rows: readonly T[]) => [...rows].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const customers = new Map<string, { name: string; phone: string }>();
  for (const row of newest([
    ...data.orders.flatMap((order) => order.customer ? [{ ...order.customer, createdAt: order.createdAt }] : []),
    ...data.quotations,
  ])) if (row.phone && !customers.has(row.phone)) customers.set(row.phone, { name: row.name, phone: row.phone });

  return [
    group("طلبات", newest(data.orders), (order) => finds([order.number, order.customer?.name, ...order.lines.map((line) => line.productName)], order.customer?.phone), (order) => ({
      key: `order:${order.id}`, title: order.number, note: [order.customer?.name, order.lines[0]?.productName].filter(Boolean).join(" · "),
      place: { tab: "orders", record: order.number }, target: { id: order.id },
    })),
    group("عروض أسعار", newest(data.quotations), (quote) => finds([quote.number, quote.name, ...quote.items.map((item) => item.title)], quote.phone), (quote) => ({
      key: `quote:${quote.number}`, title: quote.number, note: [quote.name, quote.items[0]?.title].filter(Boolean).join(" · "),
      place: { tab: "quotations", record: quote.number }, target: { search: quote.number },
    })),
    group("طلبات واتساب", data.whatsappLeads, (lead) => (!!code && lead.code === code) || finds([lead.code, lead.customerName, lead.productName], lead.customerPhone), (lead) => ({
      key: `lead:${lead.id}`, title: lead.code || lead.productName || "استفسار عام", note: [lead.customerName, lead.code && lead.productName].filter(Boolean).join(" · "),
      place: { tab: "leads", record: lead.code },
    })),
    group("عملاء", [...customers.values()], (customer) => finds([customer.name], customer.phone), (customer) => ({
      key: `customer:${customer.phone}`, title: customer.name, note: customer.phone, place: { tab: "customers" }, target: { search: customer.phone },
    })),
    group("منتجات", data.products, (product) => finds([product.name, product.englishName, product.slug]), (product) => ({
      key: `product:${product.id}`, title: product.name, place: { tab: "products", record: product.id }, target: { id: product.id },
    })),
    group("صفحات وإعدادات", data.sections, (section) => finds([section.name, section.hint]), (section) => ({
      key: `section:${section.tab}`, title: section.name, note: section.hint, place: { tab: section.tab },
    })),
  ].filter((item) => item.hits.length);
}
