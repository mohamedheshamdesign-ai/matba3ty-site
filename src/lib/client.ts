export function normalizePhone(value: string) {
  return value
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[\s()-]/g, "")
    .replace(/^(?:\+20|0020|20)(?=1)/, "0");
}

export class UnconfirmedResponse extends Error {
  constructor(
    message = "تعذّر الاتصال. راجع التتبّع قبل إعادة الإرسال أو الدفع.",
  ) {
    super(message);
  }
}

export async function api<T>(
  url: string,
  data?: unknown,
  method = "POST",
): Promise<T> {
  const interrupted = (): never => {
    throw new UnconfirmedResponse();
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
  if (!response.ok) throw new Error(result.error || "حصل خطأ. جرّب تاني.");
  return result as T;
}
export const egp = (amount: string | number) =>
  new Intl.NumberFormat("ar-EG", {
    style: "currency",
    currency: "EGP",
    maximumFractionDigits: 2,
  }).format(Number(amount));

export async function uploadFile(
  file: File,
  purpose: "design" | "receipt" | "proof",
  progress: (percent: number) => void,
) {
  if (file.size < 8 || file.size > 20 * 1024 * 1024)
    throw new Error("اختار ملف غير فارغ بحجم لحد ٢٠ ميجا.");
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
  const size = 1024 * 1024;
  const hash = Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", await file.arrayBuffer()),
    ),
    (n) => n.toString(16).padStart(2, "0"),
  ).join("");
  const key = `mt_resume_${purpose}_${hash}`;
  const count = Math.ceil(file.size / size);
  const form = new FormData();
  for (const [name, value] of Object.entries({
    purpose,
    hash,
    size: String(file.size),
    name: file.name,
  }))
    form.set(name, value);
  for (
    let index = Number(localStorage.getItem(key)) || 0;
    index < count;
    index++
  ) {
    form.set("index", String(index));
    form.set("file", file.slice(index * size, (index + 1) * size));
    try {
      await api("uploads", form, "PUT");
    } catch {
      throw new Error("الرفع توقف. اختار نفس الملف لاستكمال الرفع.");
    }
    localStorage.setItem(key, String(index + 1));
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
    progress(100);
    return result;
  } finally {
    localStorage.removeItem(key);
  }
}
