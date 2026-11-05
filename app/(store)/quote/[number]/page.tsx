import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, Clock3, Download, MessageCircle, ShieldCheck } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { formatMoney } from "@/lib/money";
import { hasQuoteAccess } from "@/lib/order-access";
import {
  QUOTE_STATUS_LABELS,
  QUOTE_STATUS_MESSAGES,
  getQuoteByNumber,
  listAttachments,
  listQuoteHistory,
} from "@/lib/quotes";
import { getOrderById } from "@/lib/orders";
import { getSettings, normalizeWhatsAppNumber } from "@/lib/settings";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "تفاصيل عرض السعر",
  robots: { index: false, follow: false },
};

const STATUS_TONE: Record<string, string> = {
  new: "badge",
  reviewing: "badge",
  quoted: "badge badge-strong",
  accepted: "badge",
  rejected: "badge",
  converted: "badge",
};

export default async function QuoteDetailPage({
  params,
}: {
  params: Promise<{ number: string }>;
}) {
  const { number } = await params;
  const quote = getQuoteByNumber(number.toUpperCase());
  if (!quote) notFound();

  const user = await getCurrentUser();
  const allowed =
    Boolean(user) || (await hasQuoteAccess(quote.id, quote.access_token_hash));
  if (!allowed) {
    return (
      <div className="container-page py-16">
        <div className="card mx-auto max-w-lg p-6 text-center">
          <h1 className="text-2xl font-semibold">طلب عرض السعر غير متاح</h1>
          <p className="mt-2 text-sm leading-7 text-ink-secondary">
            افتح الرابط من نفس المتصفح الذي أرسلت منه الطلب، أو تواصل معنا
            بذكر رقم الطلب.
          </p>
          <Link href="/quote" className="btn-primary mt-4">
            إرسال طلب جديد
          </Link>
        </div>
      </div>
    );
  }

  const attachments = listAttachments({ quoteId: quote.id });
  const history = listQuoteHistory(quote.id);
  const convertedOrder = quote.converted_order_id
    ? getOrderById(quote.converted_order_id)
    : undefined;
  const settings = getSettings();
  const whatsapp = normalizeWhatsAppNumber(settings.whatsapp || "");

  return (
    <div className="container-page py-10 sm:py-14">
      <nav className="text-xs text-ink-muted" aria-label="مسار التنقل">
        <Link href="/" className="hover:text-brand">
          الرئيسية
        </Link>
        <span className="mx-2">/</span>
        <span className="text-ink-secondary">عرض السعر</span>
      </nav>

      <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold">طلب عرض سعر {quote.number}</h1>
          <p className="mt-1 text-sm text-ink-secondary">
            {quote.product_name} ·{" "}
            {new Intl.DateTimeFormat("ar-EG", {
              dateStyle: "long",
              timeStyle: "short",
            }).format(new Date(quote.created_at))}
          </p>
        </div>
        <span className={STATUS_TONE[quote.status] || "badge"}>
          {QUOTE_STATUS_LABELS[quote.status]}
        </span>
      </div>

      <p className="mt-3 rounded-md border border-line bg-surface-muted p-3 text-sm leading-7" role="status">
        {QUOTE_STATUS_MESSAGES[quote.status]}
      </p>

      <div className="mt-8 grid gap-8 lg:grid-cols-[1.3fr_0.7fr]">
        <div className="space-y-5">
          <section className="card p-5">
            <h2 className="text-base font-semibold">تفاصيل الطلب</h2>
            <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-ink-muted">المنتج / الخدمة</dt>
                <dd>{quote.product_name}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">الاسم</dt>
                <dd>{quote.customer_name}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">الهاتف</dt>
                <dd dir="ltr" className="text-end sm:text-start">{quote.phone}</dd>
              </div>
              {quote.email && (
                <div>
                  <dt className="text-xs text-ink-muted">البريد</dt>
                  <dd dir="ltr" className="text-end sm:text-start">{quote.email}</dd>
                </div>
              )}
              {quote.notes && (
                <div className="sm:col-span-2">
                  <dt className="text-xs text-ink-muted">التفاصيل المرسلة</dt>
                  <dd className="whitespace-pre-line leading-7">{quote.notes}</dd>
                </div>
              )}
            </dl>
          </section>

          {attachments.length > 0 && (
            <section className="card p-5">
              <h2 className="text-base font-semibold">الملفات</h2>
              <ul className="mt-3 space-y-2">
                {attachments.map((file) => (
                  <li key={file.id} className="flex items-center justify-between gap-3 rounded-md border border-line px-3 py-2 text-sm">
                    <span className="min-w-0 truncate">{file.original_name}</span>
                    <a
                      href={`/api/admin/attachments/${file.id}`}
                      className="btn-ghost shrink-0 text-xs"
                    >
                      <Download className="size-4" aria-hidden />
                      تحميل
                    </a>
                  </li>
                ))}
              </ul>
              <p className="hint">تحميل الملفات متاح لصاحب الطلب والإدارة فقط.</p>
            </section>
          )}

          <section className="card p-5">
            <h2 className="text-base font-semibold">ردّنا على طلبك</h2>
            {quote.admin_response ? (
              <div className="mt-2 rounded-md border border-line bg-surface-muted p-3 text-sm leading-7">
                {quote.admin_response}
              </div>
            ) : (
              <p className="mt-2 flex items-start gap-2 text-sm text-ink-secondary">
                <Clock3 className="mt-0.5 size-4 shrink-0 text-accent-gold" aria-hidden />
                طلبك قيد المراجعة. سنرد بعرض السعر هنا بعد مراجعة التفاصيل
                والملفات.
              </p>
            )}
          </section>

          <section className="card p-5">
            <h2 className="text-base font-semibold">سجل الطلب</h2>
            {history.length === 0 ? (
              <p className="mt-2 text-sm text-ink-muted">لا يوجد سجل بعد.</p>
            ) : (
              <ol className="mt-3 space-y-3">
                {history.map((entry) => (
                  <li key={entry.id} className="flex gap-3 text-sm">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                    <div>
                      <p className="font-medium">
                        {QUOTE_STATUS_LABELS[
                          entry.status as keyof typeof QUOTE_STATUS_LABELS
                        ] || entry.status}
                      </p>
                      {entry.note && (
                        <p className="text-xs leading-6 text-ink-secondary">
                          {entry.note}
                        </p>
                      )}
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
            )}
          </section>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <div className="card p-5">
            <h2 className="text-base font-semibold">عرض السعر</h2>
            {quote.quoted_amount_cents !== null ? (
              <>
                <p className="mt-2 text-2xl font-semibold text-brand">
                  {formatMoney(quote.quoted_amount_cents, settings.currency || "EGP")}
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  القيمة النهائية تُؤكد مع تفاصيل التنفيذ والشحن.
                </p>
              </>
            ) : (
              <p className="mt-2 text-sm text-ink-secondary">
                لم يُحدد بعد. سيظهر هنا بعد المراجعة.
              </p>
            )}
            {convertedOrder && (
              <p className="mt-3 rounded-md border border-success/20 bg-success/5 p-3 text-xs leading-6 text-ink-secondary">
                تم إنشاء طلب برقم{" "}
                <span className="font-semibold" dir="ltr">
                  {convertedOrder.number}
                </span>
                . يمكنك متابعته من{" "}
                <Link href="/order/lookup" className="text-brand hover:underline">
                  متابعة الطلب
                </Link>
                .
              </p>
            )}
            {whatsapp && (
              <a
                href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(
                  `مرحباً، بخصوص طلب عرض السعر ${quote.number}`,
                )}`}
                target="_blank"
                rel="noreferrer"
                className="btn-secondary mt-4 w-full"
              >
                <MessageCircle className="size-4" aria-hidden />
                تواصل عبر واتساب
              </a>
            )}
          </div>

          <div className="card p-5">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <ShieldCheck className="size-4 text-success" aria-hidden />
              ملاحظات مهمة
            </h2>
            <ul className="mt-2 space-y-2 text-xs leading-6 text-ink-secondary">
              <li className="flex gap-2">
                <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden />
                عرض السعر لا يعني بدء التنفيذ قبل موافقتك.
              </li>
              <li className="flex gap-2">
                <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden />
                أي تغيير في الكمية أو الخامة قد يغيّر السعر.
              </li>
              <li className="flex gap-2">
                <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden />
                ملفاتك محفوظة بشكل خاص ولا تُنشر.
              </li>
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
