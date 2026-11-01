"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2, Send } from "lucide-react";

type ProductOption = { id: string; name: string };

export function QuoteForm({
  products,
  initialProductId,
}: {
  products: ProductOption[];
  initialProductId?: string;
}) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch("/api/quotes", { method: "POST", body: data });
      const result = (await response.json()) as {
        ok?: boolean;
        error?: string;
        number?: string;
      };
      if (!response.ok || !result.ok || !result.number) {
        setError(result.error || "تعذر إرسال الطلب. حاول مرة أخرى.");
        return;
      }
      router.push(`/quote/${encodeURIComponent(result.number)}`);
      router.refresh();
    } catch {
      setError("تعذر الاتصال بالخادم. تحقق من الشبكة وحاول مرة أخرى.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="card p-5 sm:p-6">
      <h2 className="text-lg font-semibold">تفاصيل طلب عرض السعر</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="label" htmlFor="productId">
            نوع المطبوعات *
          </label>
          <select
            id="productId"
            name="productId"
            className="field"
            defaultValue={initialProductId || ""}
            required
          >
            <option value="" disabled>
              اختر المنتج أو الخدمة
            </option>
            {products.map((product) => (
              <option key={product.id} value={product.id}>
                {product.name}
              </option>
            ))}
            <option value="custom">طلب مخصص / غير موجود بالقائمة</option>
          </select>
          <p className="hint">
            لو اخترت «طلب مخصص»، اكتب التفاصيل في الملاحظات.
          </p>
        </div>

        <div>
          <label className="label" htmlFor="name">
            الاسم بالكامل *
          </label>
          <input id="name" name="name" className="field" required maxLength={120} autoComplete="name" />
        </div>
        <div>
          <label className="label" htmlFor="phone">
            رقم الهاتف *
          </label>
          <input
            id="phone"
            name="phone"
            className="field"
            required
            maxLength={30}
            inputMode="tel"
            autoComplete="tel"
            dir="ltr"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="email">
            البريد الإلكتروني
          </label>
          <input id="email" name="email" type="email" className="field" maxLength={254} autoComplete="email" dir="ltr" />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="notes">
            التفاصيل المطلوبة *
          </label>
          <textarea
            id="notes"
            name="notes"
            className="field"
            required
            maxLength={4000}
            placeholder="المقاس، الورق/الخامة، الكمية، التشطيب، موعد التسليم المطلوب، وأي تفاصيل أخرى."
          />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="files">
            ملفات التصميم أو المراجع (اختياري)
          </label>
          <input
            id="files"
            name="files"
            type="file"
            multiple
            className="field file:me-3 file:rounded file:border-0 file:bg-surface-muted file:px-3 file:py-1 file:text-xs file:font-medium file:text-brand"
            accept=".pdf,.ai,.eps,.psd,.png,.jpg,.jpeg,.tif,.tiff,.zip,.rar,.cdr"
          />
          <p className="hint">
            حتى 3 ملفات، 15 ميجابايت للملف. تُحفظ الملفات بشكل خاص ولا تُنشر
            علناً.
          </p>
        </div>
      </div>

      {error && (
        <p className="mt-4 flex items-start gap-2 text-sm text-danger" role="alert">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          {error}
        </p>
      )}

      <button type="submit" className="btn-primary mt-5 w-full" disabled={submitting}>
        {submitting ? (
          <Loader2 className="size-4 animate-spin" aria-hidden />
        ) : (
          <Send className="size-4" aria-hidden />
        )}
        إرسال طلب عرض السعر
      </button>
      <p className="mt-3 text-xs leading-6 text-ink-muted">
        بالإرسال نراجع طلبك ونرد بعرض سعر واضح. لا يوجد التزام بالتنفيذ قبل
        موافقتك على العرض.
      </p>
    </form>
  );
}
