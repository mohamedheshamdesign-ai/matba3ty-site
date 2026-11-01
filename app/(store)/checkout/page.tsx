import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertTriangle, ArrowLeft, ShieldCheck } from "lucide-react";
import { CheckoutForm } from "@/components/checkout-form";
import { priceCart, readCart } from "@/lib/cart";
import { formatMoney } from "@/lib/money";
import { describeCartOptions } from "@/lib/option-labels";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "إتمام الطلب",
  robots: { index: false, follow: false },
};

export default async function CheckoutPage() {
  const cart = await readCart();
  const priced = priceCart(cart);
  if (priced.lines.length === 0) redirect("/cart");

  return (
    <div className="container-page py-10 sm:py-14">
      <nav className="text-xs text-ink-muted" aria-label="مسار التنقل">
        <Link href="/cart" className="hover:text-brand">
          السلة
        </Link>
        <span className="mx-2">/</span>
        <span className="text-ink-secondary">إتمام الطلب</span>
      </nav>
      <h1 className="mt-3 text-3xl font-semibold">إتمام الطلب</h1>
      <p className="mt-2 max-w-2xl text-sm leading-7 text-ink-secondary">
        راجع العناصر وأدخل بيانات التواصل. سيتم حساب السعر النهائي على الخادم
        مرة أخرى قبل حفظ الطلب.
      </p>

      {!priced.valid && (
        <div className="mt-5 flex items-start gap-2 rounded-md border border-danger/20 bg-danger/5 p-4 text-sm text-danger">
          <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden />
          <div>
            <p className="font-semibold">السلة تحتوي عناصر غير مكتملة السعر.</p>
            <Link href="/cart" className="underline">
              ارجع للسلة واحذفها أو اطلب عرض سعر لها.
            </Link>
          </div>
        </div>
      )}

      <div className="mt-8 grid gap-8 lg:grid-cols-[1.15fr_0.85fr]">
        <CheckoutForm valid={priced.valid} />

        <aside>
          <div className="card p-5">
            <h2 className="text-base font-semibold">ملخص الطلب</h2>
            <ul className="mt-4 space-y-3">
              {priced.lines.map((line) => (
                <li key={line.item.id} className="border-b border-line pb-3 last:border-0 last:pb-0">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-brand">
                        {line.product?.name_ar || "منتج غير متاح"}
                      </p>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        {line.item.quantity} × {line.product?.unit_label || "قطعة"}
                      </p>
                      {describeCartOptions(line.item.options).length > 0 && (
                        <p className="mt-1 text-xs leading-5 text-ink-muted">
                          {describeCartOptions(line.item.options)
                            .map((row) => `${row.label}: ${row.value}`)
                            .join(" · ")}
                        </p>
                      )}
                    </div>
                    <p className="shrink-0 text-sm font-semibold">
                      {line.ok ? formatMoney(line.priceCents, line.currency) : "—"}
                    </p>
                  </div>
                </li>
              ))}
            </ul>

            <dl className="mt-4 space-y-2 border-t border-line pt-4 text-sm">
              <div className="flex justify-between">
                <dt className="text-ink-secondary">المجموع الفرعي</dt>
                <dd className="font-semibold">{formatMoney(priced.subtotalCents, priced.currency)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ink-secondary">الشحن</dt>
                <dd className="text-ink-muted">يُحدد بعد المراجعة</dd>
              </div>
              <div className="flex justify-between border-t border-line pt-2">
                <dt className="font-semibold">الإجمالي الحالي</dt>
                <dd className="text-lg font-semibold text-brand">
                  {formatMoney(priced.subtotalCents, priced.currency)}
                </dd>
              </div>
            </dl>

            <p className="mt-4 flex items-start gap-2 text-xs leading-6 text-ink-muted">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
              لا تُقبل أي أسعار من المتصفح. كل سطر يُعاد حسابه على الخادم وقت
              تأكيد الطلب.
            </p>

            <Link href="/cart" className="btn-ghost mt-3 w-full">
              تعديل السلة
              <ArrowLeft className="size-4" aria-hidden />
            </Link>
          </div>
        </aside>
      </div>
    </div>
  );
}
