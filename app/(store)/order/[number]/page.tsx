import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Download,
  MessageCircle,
  ShieldCheck,
} from "lucide-react";
import { DesignUpload } from "@/components/design-upload";
import { getCurrentUser } from "@/lib/auth";
import { hasOrderAccess } from "@/lib/order-access";
import {
  ORDER_STATUS_LABELS,
  ORDER_STATUS_MESSAGES,
  PAYMENT_STATUS_LABELS,
  getOrderByNumber,
  listOrderHistory,
  listOrderItems,
} from "@/lib/orders";
import { listAttachments } from "@/lib/quotes";
import { formatMoney } from "@/lib/money";
import { getSettings, normalizeWhatsAppNumber } from "@/lib/settings";
import { describeCartOptions } from "@/lib/option-labels";
import type { CartOptions } from "@/lib/cart";
import { safeJson } from "@/lib/validation";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "تفاصيل الطلب",
  robots: { index: false, follow: false },
};

export default async function OrderPage({
  params,
}: {
  params: Promise<{ number: string }>;
}) {
  const { number } = await params;
  const order = getOrderByNumber(number.toUpperCase());
  if (!order) notFound();

  const user = await getCurrentUser();
  const allowed =
    Boolean(user) || (await hasOrderAccess(order.id, order.access_token_hash));
  if (!allowed) {
    return (
      <div className="container-page py-16">
        <div className="card mx-auto max-w-lg p-6 text-center">
          <h1 className="text-2xl font-semibold">الطلب غير متاح</h1>
          <p className="mt-2 text-sm leading-7 text-ink-secondary">
            للوصول لهذا الطلب استخدم رقم الطلب ورقم الهاتف من صفحة المتابعة.
          </p>
          <Link href="/order/lookup" className="btn-primary mt-4">
            متابعة طلب
          </Link>
        </div>
      </div>
    );
  }

  const items = listOrderItems(order.id);
  const history = listOrderHistory(order.id);
  const attachments = listAttachments({ orderId: order.id });
  const settings = getSettings();
  const whatsapp = normalizeWhatsAppNumber(settings.whatsapp || "");
  const createdAt = new Date(order.created_at);

  return (
    <div className="container-page py-10 sm:py-14">
      <nav className="text-xs text-ink-muted" aria-label="مسار التنقل">
        <Link href="/" className="hover:text-brand">
          الرئيسية
        </Link>
        <span className="mx-2">/</span>
        <span className="text-ink-secondary">تفاصيل الطلب</span>
      </nav>

      <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold">طلب {order.number}</h1>
          <p className="mt-1 flex items-center gap-2 text-sm text-ink-secondary">
            <CalendarDays className="size-4" aria-hidden />
            {new Intl.DateTimeFormat("ar-EG", {
              dateStyle: "long",
              timeStyle: "short",
            }).format(createdAt)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className="badge badge-strong">
            {ORDER_STATUS_LABELS[order.status]}
          </span>
          <span className="badge">
            {PAYMENT_STATUS_LABELS[order.payment_status] || order.payment_status}
          </span>
        </div>
      </div>

      <p className="mt-3 rounded-md border border-line bg-surface-muted p-3 text-sm leading-7" role="status">
        {ORDER_STATUS_MESSAGES[order.status]}
      </p>

      <div className="mt-8 grid gap-8 lg:grid-cols-[1.35fr_0.65fr]">
        <div className="space-y-5">
          <section className="card p-5">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <ClipboardList className="size-4 text-accent-cyan" aria-hidden />
              عناصر الطلب
            </h2>
            <ul className="mt-4 divide-y divide-line">
              {items.map((item) => {
                const options = safeJson<CartOptions>(item.options_json, {});
                return (
                  <li key={item.id} className="py-4 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-brand">{item.product_name}</p>
                        <p className="mt-0.5 text-xs text-ink-muted">
                          الكمية: {item.quantity}
                        </p>
                        {describeCartOptions(options).length > 0 && (
                          <p className="mt-1 text-xs leading-5 text-ink-muted">
                            {describeCartOptions(options)
                              .map((row) => `${row.label}: ${row.value}`)
                              .join(" · ")}
                          </p>
                        )}
                      </div>
                      <div className="text-end">
                        <p className="text-sm font-semibold">
                          {formatMoney(item.total_cents, order.currency)}
                        </p>
                        <p className="text-xs text-ink-muted">
                          {formatMoney(item.unit_price_cents, order.currency)} / وحدة
                        </p>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="card p-5">
            <h2 className="text-base font-semibold">بيانات التواصل والتسليم</h2>
            <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-ink-muted">الاسم</dt>
                <dd>{order.customer_name}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">الهاتف</dt>
                <dd dir="ltr" className="text-end sm:text-start">{order.phone}</dd>
              </div>
              {order.email && (
                <div>
                  <dt className="text-xs text-ink-muted">البريد</dt>
                  <dd dir="ltr" className="text-end sm:text-start">{order.email}</dd>
                </div>
              )}
              {order.city && (
                <div>
                  <dt className="text-xs text-ink-muted">المدينة</dt>
                  <dd>{order.city}</dd>
                </div>
              )}
              {order.address && (
                <div className="sm:col-span-2">
                  <dt className="text-xs text-ink-muted">العنوان</dt>
                  <dd>{order.address}</dd>
                </div>
              )}
              {order.notes && (
                <div className="sm:col-span-2">
                  <dt className="text-xs text-ink-muted">ملاحظات</dt>
                  <dd className="whitespace-pre-line">{order.notes}</dd>
                </div>
              )}
            </dl>
          </section>

          <section className="card p-5">
            <h2 className="text-base font-semibold">ملفات التصميم</h2>
            {attachments.length > 0 ? (
              <ul className="mt-3 space-y-2">
                {attachments.map((file) => (
                  <li key={file.id} className="flex items-center justify-between gap-3 rounded-md border border-line px-3 py-2 text-sm">
                    <span className="min-w-0 truncate">{file.original_name}</span>
                    <a
                      href={`/api/orders/${encodeURIComponent(order.number)}/design/${file.id}`}
                      className="btn-ghost shrink-0 text-xs"
                    >
                      <Download className="size-4" aria-hidden />
                      تحميل
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-ink-secondary">
                لا توجد ملفات مرفوعة بعد.
              </p>
            )}
            <DesignUpload orderNumber={order.number} />
          </section>

          <section className="card p-5">
            <h2 className="text-base font-semibold">سجل الطلب</h2>
            <ol className="mt-3 space-y-3">
              {history.map((entry) => (
                <li key={entry.id} className="flex gap-3 text-sm">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                  <div>
                    <p className="font-medium">
                      {ORDER_STATUS_LABELS[entry.status as keyof typeof ORDER_STATUS_LABELS] || entry.status}
                    </p>
                    {entry.note && <p className="text-xs text-ink-muted">{entry.note}</p>}
                    <p className="text-xs text-ink-muted">
                      {new Intl.DateTimeFormat("ar-EG", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      }).format(new Date(entry.created_at))}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="space-y-5 lg:sticky lg:top-24 lg:self-start">
          <div className="card p-5">
            <h2 className="text-base font-semibold">الملخص</h2>
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-ink-secondary">المجموع الفرعي</dt>
                <dd>{formatMoney(order.subtotal_cents, order.currency)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ink-secondary">الشحن</dt>
                <dd className="text-ink-muted">
                  {order.shipping_mode === "flat"
                    ? order.shipping_cents === 0
                      ? "مجاني"
                      : formatMoney(order.shipping_cents, order.currency)
                    : "يُحدد بعد المراجعة"}
                </dd>
              </div>
              {order.discount_cents > 0 && (
                <div className="flex justify-between text-success">
                  <dt>خصم</dt>
                  <dd>-{formatMoney(order.discount_cents, order.currency)}</dd>
                </div>
              )}
              <div className="flex justify-between border-t border-line pt-3 text-base font-semibold">
                <dt>الإجمالي</dt>
                <dd className="text-brand">{formatMoney(order.total_cents, order.currency)}</dd>
              </div>
            </dl>
            <p className="mt-3 flex items-start gap-2 text-xs leading-6 text-ink-muted">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
              السعر محفوظ من حساب الخادم وقت الطلب. أي تعديل لاحق يخضع لمراجعة
              وموافقة.
            </p>
          </div>

          {settings.paymentInstructions?.trim() && (
            <div className="card p-5">
              <h2 className="text-base font-semibold">تعليمات الدفع</h2>
              <p className="mt-1 whitespace-pre-line text-sm leading-7 text-ink-secondary">
                {settings.paymentInstructions}
              </p>
            </div>
          )}

          <div className="card p-5">
            <h2 className="text-base font-semibold">تحتاج مساعدة؟</h2>
            <p className="mt-1 text-sm text-ink-secondary">
              اذكر رقم الطلب {order.number} عند التواصل.
            </p>
            <div className="mt-3 flex flex-col gap-2">
              {whatsapp && (
                <a
                  href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(
                    `مرحباً، بخصوص الطلب ${order.number}`,
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-secondary"
                >
                  <MessageCircle className="size-4" aria-hidden />
                  واتساب
                </a>
              )}
              <Link href="/products" className="btn-ghost">
                متابعة التصفح
              </Link>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
