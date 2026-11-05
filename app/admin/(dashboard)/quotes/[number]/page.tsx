import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Download, MessageCircle, Save } from "lucide-react";
import { formatMoney, fromCents } from "@/lib/money";
import {
  QUOTE_STATUS_LABELS,
  allowedQuoteTransitions,
  getQuoteByNumber,
  listAttachments,
  listQuoteHistory,
} from "@/lib/quotes";
import { getOrderById } from "@/lib/orders";
import { AdminSubmitButton } from "@/components/admin-submit-button";
import { convertQuoteAction, updateQuoteAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function AdminQuoteDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ number: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { number } = await params;
  const quote = getQuoteByNumber(number.toUpperCase());
  if (!quote) notFound();
  const query = await searchParams;
  const saved = Array.isArray(query.saved) ? query.saved[0] : query.saved;
  const error = Array.isArray(query.error) ? query.error[0] : query.error;
  const attachments = listAttachments({ quoteId: quote.id });
  const phoneDigits = quote.phone.replace(/[^\d]/g, "");
  const history = listQuoteHistory(quote.id);
  const convertedOrder = quote.converted_order_id
    ? getOrderById(quote.converted_order_id)
    : undefined;
  const nextStatuses = [
    quote.status,
    ...allowedQuoteTransitions(quote.status).filter(
      (status) => status !== quote.status,
    ),
  ];

  return (
    <div className="space-y-6">
      <Link href="/admin/quotes" className="inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-brand">
        <ArrowRight className="size-4" aria-hidden />
        كل عروض الأسعار
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">عرض سعر {quote.number}</h1>
          <p className="mt-1 text-sm text-ink-secondary">
            {quote.product_name} ·{" "}
            {new Intl.DateTimeFormat("ar-EG", {
              dateStyle: "long",
              timeStyle: "short",
            }).format(new Date(quote.created_at))}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className="badge badge-strong">{QUOTE_STATUS_LABELS[quote.status]}</span>
          {phoneDigits && (
            <a
              href={`https://wa.me/${phoneDigits}?text=${encodeURIComponent(
                `مرحباً ${quote.customer_name}، بخصوص طلب عرض السعر ${quote.number}`,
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
          لا توجد تغييرات جديدة؛ لم تُسجَّل حركة مكررة.
        </p>
      ) : saved ? (
        <p className="rounded-md border border-success/20 bg-success/5 p-3 text-sm text-success">
          تم حفظ عرض السعر.
        </p>
      ) : null}
      {error && (
        <p className="rounded-md border border-danger/20 bg-danger/5 p-3 text-sm text-danger">
          {error === "amount"
            ? "قيمة العرض غير صالحة. استخدم رقماً بحد أقصى منزلتين عشريتين."
            : error === "transition"
              ? "انتقال الحالة هذا غير مسموح. استخدم تسلسل الحالات الصحيح."
              : error === "not-accepted"
                ? "لا يمكن التحويل إلا لعرض سعر مقبول."
                : "تعذر حفظ التحديث. راجع البيانات."}
        </p>
      )}

      <div className="grid gap-6 xl:grid-cols-[1.3fr_0.7fr]">
        <div className="space-y-6">
          <section className="card p-5">
            <h2 className="text-base font-semibold">بيانات العميل</h2>
            <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-ink-muted">الاسم</dt>
                <dd>{quote.customer_name}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">الهاتف</dt>
                <dd dir="ltr">{quote.phone}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">البريد</dt>
                <dd dir="ltr">{quote.email || "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">المنتج</dt>
                <dd>{quote.product_name}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-ink-muted">تفاصيل الطلب</dt>
                <dd className="whitespace-pre-line leading-7">{quote.notes || "—"}</dd>
              </div>
              {quote.quoted_amount_cents !== null && (
                <div>
                  <dt className="text-xs text-ink-muted">العرض الحالي</dt>
                  <dd className="font-semibold text-brand">
                    {formatMoney(quote.quoted_amount_cents)}
                  </dd>
                </div>
              )}
            </dl>
          </section>

          <section className="card p-5">
            <h2 className="text-base font-semibold">المرفقات</h2>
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
            {history.length === 0 ? (
              <p className="mt-2 text-sm text-ink-muted">لا يوجد سجل بعد.</p>
            ) : (
              <ol className="mt-3 space-y-2 text-sm">
                {history.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex flex-wrap items-baseline gap-2 border-b border-line pb-2 last:border-0"
                  >
                    <span className="badge">
                      {QUOTE_STATUS_LABELS[
                        entry.status as keyof typeof QUOTE_STATUS_LABELS
                      ] || entry.status}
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
            )}
            {convertedOrder && (
              <p className="mt-3 text-sm">
                الطلب الناتج:{" "}
                <Link
                  href={`/admin/orders/${convertedOrder.number}`}
                  className="font-medium text-brand hover:underline"
                >
                  {convertedOrder.number}
                </Link>
              </p>
            )}
          </section>
        </div>

        <aside>
          <section className="card p-5">
            <h2 className="text-base font-semibold">الرد على العميل</h2>
            <form action={updateQuoteAction} className="mt-3 space-y-3">
              <input type="hidden" name="number" value={quote.number} />
              <div>
                <label htmlFor="status" className="label">
                  الحالة
                </label>
                <select id="status" name="status" className="field" defaultValue={quote.status}>
                  {nextStatuses.map((status) => (
                    <option key={status} value={status}>
                      {QUOTE_STATUS_LABELS[status]}
                    </option>
                  ))}
                </select>
                <p className="hint">تظهر فقط الحالات المسموح بها من الحالة الحالية.</p>
              </div>
              <div>
                <label htmlFor="quotedAmount" className="label">
                  قيمة العرض (ج.م)
                </label>
                <input
                  id="quotedAmount"
                  name="quotedAmount"
                  className="field"
                  inputMode="decimal"
                  placeholder="مثال: 1250.00"
                  defaultValue={
                    quote.quoted_amount_cents !== null
                      ? fromCents(quote.quoted_amount_cents)
                      : ""
                  }
                />
                <p className="hint">
                  اتركه فارغاً إذا لم تحدد السعر بعد. لا تنشر رقماً قبل تأكيده.
                </p>
              </div>
              <div>
                <label htmlFor="adminResponse" className="label">
                  نص الرد
                </label>
                <textarea
                  id="adminResponse"
                  name="adminResponse"
                  className="field"
                  maxLength={4000}
                  defaultValue={quote.admin_response || ""}
                  placeholder="تفاصيل العرض، ما يتضمنه، وأي ملاحظات."
                />
              </div>
              <div>
                <label htmlFor="note" className="label">
                  رسالة للعميل (تظهر في السجل)
                </label>
                <input id="note" name="note" className="field" maxLength={2000} />
              </div>
              <div>
                <label htmlFor="internalNote" className="label">
                  ملاحظة داخلية (لا تظهر للعميل)
                </label>
                <input id="internalNote" name="internalNote" className="field" maxLength={2000} />
              </div>
              <AdminSubmitButton className="btn-primary w-full text-sm">
                <Save className="size-4" aria-hidden />
                حفظ وعرض للعميل
              </AdminSubmitButton>
            </form>
            <p className="mt-3 text-xs leading-6 text-ink-muted">
              يظهر الرد والقيمة للعميل في صفحة طلب عرض السعر.
            </p>
            {quote.status === "accepted" && (
              <form action={convertQuoteAction} className="mt-3">
                <input type="hidden" name="number" value={quote.number} />
                <AdminSubmitButton
                  className="btn-secondary w-full text-sm"
                  pendingLabel="جارٍ التحويل…"
                >
                  تحويل إلى طلب
                </AdminSubmitButton>
              </form>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
