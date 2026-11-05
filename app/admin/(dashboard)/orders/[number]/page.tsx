import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowRight,
  Download,
  MessageCircle,
  Save,
  ShieldCheck,
} from "lucide-react";
import { formatMoney } from "@/lib/money";
import {
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  allowedOrderTransitions,
  getOrderByNumber,
  listOrderHistory,
  listOrderItems,
} from "@/lib/orders";
import { AdminSubmitButton } from "@/components/admin-submit-button";
import { listAttachments } from "@/lib/quotes";
import { describeCartOptions } from "@/lib/option-labels";
import type { CartOptions } from "@/lib/cart";
import { safeJson } from "@/lib/validation";
import {
  updateOrderPaymentAction,
  updateOrderStatusAction,
} from "../actions";

export const dynamic = "force-dynamic";

export default async function AdminOrderDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ number: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { number } = await params;
  const order = getOrderByNumber(number.toUpperCase());
  if (!order) notFound();
  const query = await searchParams;
  const saved = Array.isArray(query.saved) ? query.saved[0] : query.saved;
  const error = Array.isArray(query.error) ? query.error[0] : query.error;
  const errorMessage =
    error === "transition"
      ? "لا يمكن إعادة فتح طلب مكتمل أو ملغي. هذه الحالة نهائية."
      : error
        ? "تعذر تنفيذ التحديث. راجع القيمة وحاول مرة أخرى."
        : "";

  const items = listOrderItems(order.id);
  const history = listOrderHistory(order.id);
  const attachments = listAttachments({ orderId: order.id });
  const phoneDigits = order.phone.replace(/[^\d]/g, "");
  const nextStatuses = [
    order.status,
    ...allowedOrderTransitions(order.status).filter(
      (status) => status !== order.status,
    ),
  ];

  return (
    <div className="space-y-6">
      <Link href="/admin/orders" className="inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-brand">
        <ArrowRight className="size-4" aria-hidden />
        كل الطلبات
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">طلب {order.number}</h1>
          <p className="mt-1 text-sm text-ink-secondary">
            {new Intl.DateTimeFormat("ar-EG", {
              dateStyle: "long",
              timeStyle: "short",
            }).format(new Date(order.created_at))}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className="badge badge-strong">{ORDER_STATUS_LABELS[order.status]}</span>
          <span className="badge">{PAYMENT_STATUS_LABELS[order.payment_status] || order.payment_status}</span>
          {phoneDigits && (
            <a
              href={`https://wa.me/${phoneDigits}?text=${encodeURIComponent(
                `مرحباً ${order.customer_name}، بخصوص طلبكم ${order.number}`,
              )}`}
              target="_blank"
              rel="noreferrer"
              className="btn-secondary text-xs"
            >
              <MessageCircle className="size-3.5" aria-hidden />
              واتساب العميل
            </a>
          )}
        </div>
      </div>

      {saved === "same" ? (
        <p className="rounded-md border border-line bg-surface-muted p-3 text-sm text-ink-secondary">
          الحالة محدثة بالفعل؛ لم تُسجَّل حركة مكررة.
        </p>
      ) : saved === "payment-same" ? (
        <p className="rounded-md border border-line bg-surface-muted p-3 text-sm text-ink-secondary">
          حالة الدفع محدثة بالفعل.
        </p>
      ) : saved ? (
        <p className="rounded-md border border-success/20 bg-success/5 p-3 text-sm text-success">
          تم حفظ التحديث.
        </p>
      ) : null}
      {error && (
        <p className="rounded-md border border-danger/20 bg-danger/5 p-3 text-sm text-danger">
          {errorMessage}
        </p>
      )}

      <div className="grid gap-6 xl:grid-cols-[1.4fr_0.6fr]">
        <div className="space-y-6">
          <section className="card p-5">
            <h2 className="text-base font-semibold">العناصر</h2>
            <ul className="mt-3 divide-y divide-line">
              {items.map((item) => {
                const options = safeJson<CartOptions>(item.options_json, {});
                return (
                  <li key={item.id} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-brand">{item.product_name}</p>
                        <p className="text-xs text-ink-muted">
                          الكمية {item.quantity} · نسخة القاعدة {item.pricing_rule_version ?? "—"}
                        </p>
                        {describeCartOptions(options).length > 0 && (
                          <p className="mt-1 text-xs leading-5 text-ink-muted">
                            {describeCartOptions(options)
                              .map((row) => `${row.label}: ${row.value}`)
                              .join(" · ")}
                          </p>
                        )}
                      </div>
                      <p className="text-sm font-semibold">
                        {formatMoney(item.total_cents, order.currency)}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
            <dl className="mt-4 space-y-1.5 border-t border-line pt-4 text-sm">
              <div className="flex justify-between">
                <dt className="text-ink-muted">المجموع الفرعي</dt>
                <dd>{formatMoney(order.subtotal_cents, order.currency)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ink-muted">الشحن</dt>
                <dd>
                  {order.shipping_mode === "flat"
                    ? formatMoney(order.shipping_cents, order.currency)
                    : "يُحدد بعد المراجعة"}
                </dd>
              </div>
              <div className="flex justify-between font-semibold">
                <dt>الإجمالي</dt>
                <dd className="text-brand">{formatMoney(order.total_cents, order.currency)}</dd>
              </div>
            </dl>
          </section>

          <section className="card p-5">
            <h2 className="text-base font-semibold">بيانات العميل</h2>
            <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-ink-muted">الاسم</dt>
                <dd>{order.customer_name}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">الهاتف</dt>
                <dd dir="ltr">{order.phone}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">البريد</dt>
                <dd dir="ltr">{order.email || "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">المدينة</dt>
                <dd>{order.city || "—"}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-ink-muted">العنوان</dt>
                <dd>{order.address || "—"}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-ink-muted">ملاحظات العميل</dt>
                <dd className="whitespace-pre-line">{order.notes || "—"}</dd>
              </div>
            </dl>
          </section>

          <section className="card p-5">
            <h2 className="text-base font-semibold">ملفات التصميم</h2>
            {attachments.length === 0 ? (
              <p className="mt-2 text-sm text-ink-muted">لا توجد مرفقات.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {attachments.map((file) => (
                  <li key={file.id} className="flex items-center justify-between gap-3 rounded-md border border-line px-3 py-2 text-sm">
                    <span className="min-w-0 truncate">{file.original_name}</span>
                    <a href={`/api/admin/attachments/${file.id}`} className="btn-ghost shrink-0 text-xs">
                      <Download className="size-4" aria-hidden />
                      تحميل
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card p-5">
            <h2 className="text-base font-semibold">سجل الحالة</h2>
            <ol className="mt-3 space-y-2 text-sm">
              {history.map((entry) => (
                <li key={entry.id} className="flex flex-wrap items-baseline gap-2 border-b border-line pb-2 last:border-0">
                  <span className="badge">
                    {ORDER_STATUS_LABELS[entry.status as keyof typeof ORDER_STATUS_LABELS] || entry.status}
                  </span>
                  <span className="text-xs text-ink-muted">
                    {new Intl.DateTimeFormat("ar-EG", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    }).format(new Date(entry.created_at))}
                  </span>
                  {entry.note && (
                    <span className="text-xs text-ink-secondary">
                      للعميل: {entry.note}
                    </span>
                  )}
                  {entry.internal_note && (
                    <span className="rounded bg-accent-gold/10 px-1.5 py-0.5 text-xs text-ink-secondary">
                      داخلي: {entry.internal_note}
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="space-y-5">
          <section className="card p-5">
            <h2 className="text-base font-semibold">تحديث الحالة</h2>
            <form action={updateOrderStatusAction} className="mt-3 space-y-3">
              <input type="hidden" name="number" value={order.number} />
              <div>
                <label htmlFor="status" className="label">
                  الحالة
                </label>
                <select id="status" name="status" className="field" defaultValue={order.status}>
                  {nextStatuses.map((status) => (
                    <option key={status} value={status}>
                      {ORDER_STATUS_LABELS[status]}
                    </option>
                  ))}
                </select>
                <p className="hint">تظهر فقط الحالات المسموح بها من الحالة الحالية.</p>
              </div>
              <div>
                <label htmlFor="note" className="label">
                  رسالة للعميل (تظهر في سجل الطلب)
                </label>
                <input id="note" name="note" className="field" maxLength={500} />
              </div>
              <div>
                <label htmlFor="internalNote" className="label">
                  ملاحظة داخلية (لا تظهر للعميل)
                </label>
                <input id="internalNote" name="internalNote" className="field" maxLength={500} />
              </div>
              <AdminSubmitButton className="btn-primary w-full text-sm">
                <Save className="size-4" aria-hidden />
                حفظ الحالة
              </AdminSubmitButton>
            </form>
          </section>

          <section className="card p-5">
            <h2 className="text-base font-semibold">حالة الدفع</h2>
            <form action={updateOrderPaymentAction} className="mt-3 space-y-3">
              <input type="hidden" name="number" value={order.number} />
              <select name="paymentStatus" className="field" defaultValue={order.payment_status}>
                {Object.entries(PAYMENT_STATUS_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              <AdminSubmitButton
                className="btn-secondary w-full text-sm"
                pendingLabel="جارٍ الحفظ…"
              >
                حفظ حالة الدفع
              </AdminSubmitButton>
            </form>
            <p className="mt-3 flex items-start gap-2 text-xs leading-6 text-ink-muted">
              <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden />
              الدفع يدوي. لا تسجل مبلغاً مدفوعاً قبل التحقق منه.
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}
