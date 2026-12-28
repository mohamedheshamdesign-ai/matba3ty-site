// The customer's own contact details, remembered on their device only, so
// the product page and the cart ask for them once.
import { normalizePhone } from "./client";

export interface CustomerDraft {
  name: string;
  phone: string;
  governorate: string;
  address: string;
  notes: string;
}
export const emptyCustomer: CustomerDraft = { name: "", phone: "", governorate: "", address: "", notes: "" };
const KEY = "mt_customer";

/** A gentle note for a mobile number that cannot be right. It never blocks
 * the order: the number is optional and WhatsApp carries the real one. */
export function phoneNote(value: string): string {
  if (!value.trim() || /^01[0125]\d{8}$/.test(normalizePhone(value))) return "";
  return "راجع الرقم: موبايل مصري من 11 رقم يبدأ بـ 01.";
}

export function readCustomer(): CustomerDraft {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    if (!saved || typeof saved !== "object") return emptyCustomer;
    return Object.fromEntries(
      Object.keys(emptyCustomer).map((field) =>
        [field, typeof saved[field] === "string" ? saved[field] : ""]),
    ) as unknown as CustomerDraft;
  } catch {
    return emptyCustomer;
  }
}
export function saveCustomer(customer: CustomerDraft): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(customer));
  } catch {
    // Private browsing may block storage; the form still works.
  }
}
