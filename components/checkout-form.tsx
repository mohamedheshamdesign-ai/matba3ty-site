"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2 } from "lucide-react";

export function CheckoutForm({ valid }: { valid: boolean }) {
  const router = useRouter();
  const idempotencyKey = useMemo(() => crypto.randomUUID(), []);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid) return;
    setSubmitting(true);
    setError("");
    const data = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: data.get("name"),
          phone: data.get("phone"),
          email: data.get("email"),
          city: data.get("city"),
          address: data.get("address"),
          notes: data.get("notes"),
          idempotencyKey,
        }),
      });
      const result = (await response.json()) as {
        ok?: boolean;
        error?: string;
        number?: string;
      };
      if (!response.ok || !result.ok || !result.number) {
        setError(result.error || "تعذر إنشاء الطلب. حاول مرة أخرى.");
        return;
      }
      router.push(`/order/${encodeURIComponent(result.number)}`);
      router.refresh();
    } catch {
      setError("تعذر الاتصال بالخادم. تحقق من الشبكة وحاول مرة أخرى.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="card p-5 sm:p-6">
      <h2 className="text-lg font-semibold">بيانات التواصل</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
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
        <div>
          <label className="label" htmlFor="email">
            البريد الإلكتروني
          </label>
          <input id="email" name="email" type="email" className="field" maxLength={254} autoComplete="email" dir="ltr" />
        </div>
        <div>
          <label className="label" htmlFor="city">
            المدينة / المحافظة
          </label>
          <input id="city" name="city" className="field" maxLength={120} autoComplete="address-level2" />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="address">
            العنوان
          </label>
          <input id="address" name="address" className="field" maxLength={500} autoComplete="street-address" />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="notes">
            ملاحظات على الطلب
          </label>
          <textarea
            id="notes"
            name="notes"
            className="field"
            maxLength={2000}
            placeholder="أي تفاصيل إضافية عن التنفيذ أو التسليم"
          />
        </div>
      </div>

      <div className="mt-5 rounded-md border border-line bg-surface-muted p-3 text-xs leading-6 text-ink-secondary">
        الدفع والشحن يتم تأكيدهما معك بعد مراجعة الطلب. لن يتم خصم أي مبلغ
        تلقائياً، والدفع اليدوي فقط في هذه المرحلة.
      </div>

      {error && (
        <p className="mt-4 flex items-start gap-2 text-sm text-danger" role="alert">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          {error}
        </p>
      )}

      <button type="submit" className="btn-primary mt-5 w-full" disabled={!valid || submitting}>
        {submitting && <Loader2 className="size-4 animate-spin" aria-hidden />}
        تأكيد الطلب
      </button>
    </form>
  );
}
