import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, ArrowLeft, ShoppingCart, Trash2 } from "lucide-react";
import { priceCart, readCart } from "@/lib/cart";
import { formatDecimalMoney, formatMoney } from "@/lib/money";
import { describeCartOptions } from "@/lib/option-labels";
import { getSettings, estimateShippingFromSettings } from "@/lib/settings";
import {
  clearCartAction,
  removeCartItem,
  updateCartQuantity,
} from "./actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "سلة التسوق",
  robots: { index: false, follow: false },
};

export default async function CartPage() {
  const cart = await readCart();
  const priced = priceCart(cart);
  const shipping = estimateShippingFromSettings(
    getSettings(),
    priced.subtotalCents,
  );
  const totalCents = priced.subtotalCents + shipping.cents;

  if (priced.lines.length === 0) {
    return (
      <div className="container-page py-14 sm:py-20">
        <div className="card mx-auto flex max-w-lg flex-col items-center gap-3 px-6 py-14 text-center">
          <ShoppingCart className="size-10 text-ink-muted" aria-hidden />
          <h1 className="text-2xl font-semibold">سلة التسوق فارغة</h1>
          <p className="text-sm leading-7 text-ink-secondary">
            تصفح المنتجات ذات السعر المباشر، أو أرسل طلب عرض سعر للمنتجات التي
            تحتاج مراجعة.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Link href="/products" className="btn-primary">
              تصفح المنتجات
            </Link>
            <Link href="/quote" className="btn-secondary">
              طلب عرض سعر
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="container-page py-10 sm:py-14">
      <h1 className="text-3xl font-semibold">سلة التسوق</h1>
      <p className="mt-2 text-sm text-ink-secondary">
        الأسعار معروضة من الخادم. يُعاد حساب كل عنصر قبل إتمام الطلب.
      </p>

      <div className="mt-8 grid gap-8 lg:grid-cols-[1.4fr_0.6fr]">
        <div className="space-y-4">
          {priced.lines.map((line) => (
            <article key={line.item.id} className="card p-4 sm:p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-brand">
                    {line.product ? (
                      <Link href={`/products/${line.product.slug}`} className="hover:underline">
                        {line.product.name_ar}
                      </Link>
                    ) : (
                      "منتج غير متاح"
                    )}
                  </h2>
                  <p className="mt-1 text-xs text-ink-muted">
                    الكمية: {line.item.quantity} {line.product?.unit_label || "قطعة"}
                  </p>
                  {describeCartOptions(line.item.options).length > 0 && (
                    <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
                      {describeCartOptions(line.item.options).map((row) => (
                        <div key={row.label} className="flex gap-1">
                          <dt>{row.label}:</dt>
                          <dd className="text-ink-secondary">{row.value}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </div>
                <div className="text-start sm:text-end">
                  {line.ok ? (
                    <>
                      <p className="text-lg font-semibold text-brand">
                        {formatMoney(line.priceCents, line.currency)}
                      </p>
                      {line.unitPrice && (
                        <p className="text-xs text-ink-muted">
                          الوحدة: {formatDecimalMoney(line.unitPrice, line.currency)}
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="text-sm font-medium text-danger">السعر غير مكتمل</p>
                  )}
                </div>
              </div>

              {line.errors.length > 0 && (
                <div className="mt-3 flex items-start gap-2 rounded-md border border-danger/20 bg-danger/5 p-3 text-xs text-danger">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <div>
                    {line.errors.map((error) => (
                      <p key={error.code}>{error.message}</p>
                    ))}
                  </div>
                </div>
              )}

              <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line pt-3">
                <form action={updateCartQuantity} className="flex items-end gap-2">
                  <input type="hidden" name="id" value={line.item.id} />
                  <div>
                    <label htmlFor={`qty-${line.item.id}`} className="sr-only">
                      الكمية
                    </label>
                    <input
                      id={`qty-${line.item.id}`}
                      name="quantity"
                      type="number"
                      min={1}
                      max={1_000_000}
                      defaultValue={line.item.quantity}
                      className="field w-28"
                    />
                  </div>
                  <button type="submit" className="btn-secondary">
                    تحديث
                  </button>
                </form>
                <form action={removeCartItem}>
                  <input type="hidden" name="id" value={line.item.id} />
                  <button
                    type="submit"
                    className="btn-ghost text-danger hover:bg-danger/5"
                  >
                    <Trash2 className="size-4" aria-hidden />
                    حذف
                  </button>
                </form>
              </div>
            </article>
          ))}

          <form action={clearCartAction}>
            <button type="submit" className="btn-ghost text-ink-muted">
              تفريغ السلة
            </button>
          </form>
        </div>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="card p-5">
            <h2 className="text-base font-semibold">ملخص الطلب</h2>
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-ink-secondary">المجموع الفرعي</dt>
                <dd className="font-semibold">
                  {formatMoney(priced.subtotalCents, priced.currency)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ink-secondary">الشحن</dt>
                {shipping.quote ? (
                  <dd className="text-ink-muted">يُحدد بعد المراجعة</dd>
                ) : shipping.freeByThreshold ? (
                  <dd className="font-semibold text-success">مجاني</dd>
                ) : (
                  <dd className="font-semibold">
                    {formatMoney(shipping.cents, priced.currency)}
                  </dd>
                )}
              </div>
            </dl>
            <div className="mt-4 flex justify-between border-t border-line pt-4">
              <span className="font-semibold">
                {shipping.quote ? "الإجمالي قبل الشحن" : "الإجمالي"}
              </span>
              <span className="text-lg font-semibold text-brand">
                {formatMoney(totalCents, priced.currency)}
              </span>
            </div>

            {priced.valid ? (
              <Link href="/checkout" className="btn-primary mt-5 w-full">
                إتمام الطلب
                <ArrowLeft className="size-4" aria-hidden />
              </Link>
            ) : (
              <p className="mt-5 rounded-md border border-danger/20 bg-danger/5 p-3 text-xs leading-6 text-danger">
                لا يمكن إتمام الطلب حتى تحذف العناصر غير مكتملة السعر أو تطلب
                عرض سعر منفصل لها.
              </p>
            )}
            <Link href="/products" className="btn-ghost mt-2 w-full">
              متابعة التصفح
            </Link>
            <p className="mt-3 text-xs leading-6 text-ink-muted">
              {shipping.quote
                ? "الشحن يُحدد بعد مراجعة الطلب. "
                : "الشحن محسوب حسب إعدادات المتجر. "}
              الدفع يدوي ويُنسّق معك بعد المراجعة. لا يتم خصم أي مبلغ تلقائياً.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
