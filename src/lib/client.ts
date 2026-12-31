import { debugEvent, outcomes } from "./staging";

export function normalizePhone(value: string) {
  return value
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[\s()-]/g, "")
    .replace(/^(?:\+20|0020|20)(?=1)/, "0");
}

export class UnconfirmedResponse extends Error {
  constructor(
    message = "الاتصال اتقطع. اتأكد من النت وجرّب تاني.",
  ) {
    super(message);
  }
}

class RequestConflict extends Error {}

export async function api<T>(
  url: string,
  data?: unknown,
  method = "POST",
): Promise<T> {
  const interrupted = (): never => {
    throw new UnconfirmedResponse(
      url.startsWith("admin") ? "الاتصال اتقطع ومش متأكدين إن التغيير اتحفظ. حدّث البيانات وراجعها قبل ما تحفظ تاني."
      : url.startsWith("orders") ? "تعذّر الاتصال. راجع التتبّع قبل إعادة الإرسال."
      : undefined,
    );
  };
  const response = await fetch(`/api/v1/${url}`, {
    method,
    headers:
      data instanceof FormData
        ? undefined
        : { "Content-Type": "application/json" },
    body:
      data === undefined
        ? undefined
        : data instanceof FormData
          ? data
          : JSON.stringify(data),
  }).catch(interrupted);
  const result = await response.json().catch(interrupted);
  if (response.status >= 500) throw new UnconfirmedResponse(result?.error);
  if (response.status === 409) throw new RequestConflict(result.error);
  if (!response.ok) throw new Error(result.error || "حصل خطأ. جرّب تاني.");
  if (response.status === 201 && !result?.existing) {
    if (url === "orders") debugEvent("demo_order_created");
    if (url === "quotations") debugEvent("quotation_submitted");
  }
  if (url === "staging/payment") {
    const outcome = outcomes.find(value => value === result?.outcome);
    if (outcome) debugEvent(`demo_payment_${outcome}`);
  }
  return result as T;
}
// Money is always shown in Egyptian pounds (never piastres, no trailing
// zeros) with Latin digits, matching quantities, sizes and phone numbers.
/** Counts as people say them: طلب واحد، طلبين، 3 طلبات، 11 طلب. */
export const counted = (count: number, one: string, two: string, few: string, many: string) =>
  count === 1 ? one
  : count === 2 ? two
  : count >= 3 && count <= 10 ? `${count} ${few}`
  : `${count} ${many}`;
export const offersCount = (count: number) => counted(count, "عرض واحد", "عرضين", "عروض", "عرض");
export const productsCount = (count: number) => counted(count, "منتج واحد", "منتجان", "منتجات", "منتج");
export const ordersCount = (count: number) => counted(count, "طلب واحد", "طلبين", "طلبات", "طلب");
export const egp = (amount: string | number) =>
  new Intl.NumberFormat("ar-EG-u-nu-latn", {
    style: "currency",
    currency: "EGP",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(Number(amount));
/** The same amount taken off, with the minus kept in front of the digits inside Arabic text. */
export const egpOff = (amount: string | number) =>
  egp(amount).replace(/\d[\d,.]*\d|\d/, (digits) => `\u2066\u2212${digits}\u2069`);

export async function uploadFile(
  file: File,
  purpose: "design" | "receipt" | "proof",
  progress: (percent: number) => void,
  retainForRetry = false,
) {
  if (
    !(
      purpose === "design"
        ? /\.(pdf|ai|psd|png|jpe?g)$/i
        : /\.(pdf|png|jpe?g)$/i
    ).test(file.name)
  )
    throw new Error(
      "الصيغة مش مدعومة. صدّر الملف بصيغة PDF أو PNG أو JPG وجرب تاني.",
    );
  if (file.size < 8 || file.size > 20 * 1024 * 1024)
    throw new Error("اختار ملف غير فارغ بحجم لحد 20 ميجا.");
  const size = 1024 * 1024;
  const hash = Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", await file.arrayBuffer()),
    ),
    (n) => n.toString(16).padStart(2, "0"),
  ).join("");
  const nameKey = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(file.name))),
    value => value.toString(16).padStart(2, "0")).join("");
  const key = `mt_resume_${purpose}_${hash}_${file.size}_${nameKey}`;
  const count = Math.ceil(file.size / size);
  const form = new FormData();
  for (const [name, value] of Object.entries({
    purpose,
    hash,
    size: String(file.size),
    name: file.name,
  }))
    form.set(name, value);
  let start = 0;
  let attemptId = crypto.randomUUID();
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "null") as { id?: unknown; next?: unknown } | null;
    if (typeof saved?.id === "string" && /^[0-9a-f-]{36}$/i.test(saved.id) &&
        Number.isInteger(saved.next) && Number(saved.next) > 0 && Number(saved.next) <= count) {
      attemptId = saved.id;
      start = Number(saved.next);
    }
  } catch {
    // A browser may allow uploads while blocking persistent storage.
  }
  form.set("attemptId", attemptId);
  function remember(next: number) {
    try {
      if (next) localStorage.setItem(key, JSON.stringify({ id: attemptId, next }));
      else localStorage.removeItem(key);
    } catch {
      // Resume hints are optional. The server checks the assembled file.
    }
  }
  async function transfer(
    first: number,
  ): Promise<{ id: string; name: string }> {
    for (let index = first; index < count; index++) {
      form.set("index", String(index));
      form.set("file", file.slice(index * size, (index + 1) * size));
      try {
        await api("uploads", form, "PUT");
      } catch {
        throw new Error(retainForRetry
          ? "الرفع توقف. اضغط على إعادة محاولة الرفع عشان تكمّل بنفس الملف."
          : "الرفع توقف. اختار نفس الملف لاستكمال الرفع.");
      }
      remember(index + 1);
      progress(Math.floor((95 * (index + 1)) / count));
    }
    form.delete("file");
    form.set("index", String(count));
    try {
      const result = await api<{ id: string; name: string }>(
        "uploads",
        form,
        "PUT",
      );
      remember(0);
      progress(100);
      return result;
    } catch (error) {
      if (error instanceof RequestConflict) {
        remember(0);
        // Only an explicit assembly rejection is safe to retry automatically.
        if (first > 0) {
          progress(0);
          return transfer(0);
        }
      }
      throw error;
    }
  }
  return transfer(start);
}
