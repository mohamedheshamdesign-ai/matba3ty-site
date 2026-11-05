"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2, ShoppingCart } from "lucide-react";
import { formatDecimalMoney } from "@/lib/money";
import type { ConfigField } from "@/lib/product-options";
import type { PublicPriceResult } from "@/lib/pricing/types";

type Props = {
  productId: string;
  productName: string;
  unitLabel: string;
  fields: ConfigField[];
  currency: string;
};

export function ProductConfigurator({
  productId,
  productName,
  unitLabel,
  fields,
  currency,
}: Props) {
  const router = useRouter();
  const [quantity, setQuantity] = useState(500);
  const [values, setValues] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const field of fields) {
      if (field.type === "select" && field.options?.length) {
        initial[field.key] = field.options[0].value;
      }
    }
    return initial;
  });
  const [price, setPrice] = useState<PublicPriceResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  const requestId = useRef(0);

  const options = useMemo(() => {
    const parsed: Record<string, string | number> = {};
    for (const field of fields) {
      const raw = values[field.key];
      if (raw === undefined || raw === "") continue;
      if (field.type === "number") {
        const number = Number(raw);
        if (Number.isFinite(number)) parsed[field.key] = number;
      } else {
        parsed[field.key] = raw;
      }
    }
    return parsed;
  }, [fields, values]);

  useEffect(() => {
    const current = ++requestId.current;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      setError("");
      try {
        const response = await fetch("/api/price", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ productId, quantity, options }),
          signal: controller.signal,
        });
        const data = (await response.json()) as PublicPriceResult;
        if (current === requestId.current) setPrice(data);
      } catch (caught) {
        if ((caught as Error).name !== "AbortError" && current === requestId.current) {
          setError("تعذر حساب السعر الآن. حاول مرة أخرى.");
        }
      } finally {
        if (current === requestId.current) setLoading(false);
      }
    }, 350);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [productId, quantity, options]);

  async function addToCart() {
    setAdding(true);
    setError("");
    try {
      const response = await fetch("/api/cart", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ productId, quantity, options }),
      });
      const data = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !data.ok) {
        setError(data.error || "تعذر إضافة المنتج للسلة");
        return;
      }
      router.push("/cart");
      router.refresh();
    } catch {
      setError("تعذر الاتصال بالخادم. حاول مرة أخرى.");
    } finally {
      setAdding(false);
    }
  }

  const canAdd = Boolean(price?.ok && price.price);

  return (
    <div className="card p-5 sm:p-6">
      <h2 className="text-lg font-semibold">احسب سعرك</h2>
      <p className="mt-1 text-xs text-ink-muted">
        السعر يُحسب على الخادم حسب اختياراتك، ويُعاد التحقق منه عند إتمام الطلب.
      </p>

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        {fields.map((field) => (
          <div key={field.key} className={field.type === "select" ? "sm:col-span-2" : ""}>
            <label className="label" htmlFor={`field-${field.key}`}>
              {field.label}
            </label>
            {field.type === "select" ? (
              <select
                id={`field-${field.key}`}
                className="field"
                value={values[field.key] ?? ""}
                onChange={(event) =>
                  setValues((current) => ({
                    ...current,
                    [field.key]: event.target.value,
                  }))
                }
              >
                {field.options?.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id={`field-${field.key}`}
                type="number"
                className="field"
                min={field.min}
                max={field.max}
                step={field.step}
                value={values[field.key] ?? ""}
                onChange={(event) =>
                  setValues((current) => ({
                    ...current,
                    [field.key]: event.target.value,
                  }))
                }
              />
            )}
            {field.help && <p className="hint">{field.help}</p>}
          </div>
        ))}

        <div className="sm:col-span-2">
          <label className="label" htmlFor="configurator-quantity">
            الكمية ({unitLabel})
          </label>
          <input
            id="configurator-quantity"
            type="number"
            className="field"
            min={1}
            max={1_000_000}
            step={1}
            value={quantity}
            onChange={(event) =>
              setQuantity(Math.max(1, Number(event.target.value) || 1))
            }
          />
        </div>
      </div>

      <div className="mt-5 rounded-lg border border-line bg-surface-muted p-4" aria-live="polite" role="status">
        <p className="text-xs font-medium text-ink-muted">السعر الإجمالي</p>
        {loading ? (
          <p className="mt-1 flex items-center gap-2 text-sm text-ink-secondary">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            جارٍ الحساب…
          </p>
        ) : price?.ok && price.price ? (
          <>
            <p className="mt-1 text-2xl font-semibold text-brand">
              {formatDecimalMoney(price.price, currency)}
            </p>
            {price.unitPrice && (
              <p className="mt-0.5 text-xs text-ink-muted">
                سعر الوحدة: {formatDecimalMoney(price.unitPrice, currency)}
              </p>
            )}
          </>
        ) : (
          <p className="mt-1 text-sm text-ink-secondary">
            {price?.errors?.[0]?.message ||
              "اختر المواصفات لعرض السعر. إذا لم يكتمل السعر اطلب عرض سعر."}
          </p>
        )}
      </div>

      {error && (
        <p className="mt-3 flex items-start gap-2 text-sm text-danger" role="alert">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          {error}
        </p>
      )}

      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          className="btn-primary flex-1"
          disabled={!canAdd || adding}
          onClick={addToCart}
        >
          {adding ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : (
            <ShoppingCart className="size-4" aria-hidden />
          )}
          أضف للسلة
        </button>
        <a
          href={`/quote?product=${encodeURIComponent(productId)}`}
          className="btn-secondary flex-1"
        >
          اطلب عرض سعر
        </a>
      </div>
      <p className="mt-3 text-xs text-ink-muted">
        {productName} — الأسعار نهائية بعد مراجعة الخادم واعتماد الطلب. لا ننشئ
        طلباً مباشراً بدون اعتماد، وإلا فالأفضل اختيار عرض سعر.
      </p>
    </div>
  );
}
