import Link from "next/link";
import { Search } from "lucide-react";
import {
  QUOTE_STATUSES,
  QUOTE_STATUS_LABELS,
  listQuotes,
} from "@/lib/quotes";
import { formatMoney } from "@/lib/money";

export const dynamic = "force-dynamic";

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

export default async function AdminQuotesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const status = first(params.status);
  const query = first(params.q);
  const quotes = listQuotes({
    status: QUOTE_STATUSES.includes(status as (typeof QUOTE_STATUSES)[number])
      ? status
      : undefined,
    query: query || undefined,
    limit: 100,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">عروض الأسعار</h1>
        <p className="mt-1 text-sm text-ink-secondary">
          مراجعة طلبات العملاء وإرسال عرض السعر والرد.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <Link href="/admin/quotes" className={`badge ${!status ? "badge-strong" : "hover:border-line-strong"}`}>
          الكل
        </Link>
        {QUOTE_STATUSES.map((value) => (
          <Link
            key={value}
            href={`/admin/quotes?status=${value}`}
            className={`badge ${status === value ? "badge-strong" : "hover:border-line-strong"}`}
          >
            {QUOTE_STATUS_LABELS[value]}
          </Link>
        ))}
      </div>

      <form action="/admin/quotes" className="flex max-w-lg gap-2">
        {status && <input type="hidden" name="status" value={status} />}
        <label htmlFor="quote-search" className="sr-only">
          بحث
        </label>
        <input
          id="quote-search"
          name="q"
          type="search"
          defaultValue={query}
          className="field"
          placeholder="رقم الطلب، الاسم، الهاتف، أو المنتج"
        />
        <button type="submit" className="btn-secondary shrink-0">
          <Search className="size-4" aria-hidden />
          بحث
        </button>
      </form>

      {quotes.length === 0 ? (
        <div className="card p-8 text-center text-sm text-ink-muted">
          لا توجد عروض مطابقة.
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface-muted text-xs text-ink-muted">
                <tr>
                  <th className="px-4 py-3 text-start font-medium">العرض</th>
                  <th className="px-4 py-3 text-start font-medium">العميل</th>
                  <th className="px-4 py-3 text-start font-medium">المنتج</th>
                  <th className="px-4 py-3 text-start font-medium">الحالة</th>
                  <th className="px-4 py-3 text-start font-medium">القيمة</th>
                  <th className="px-4 py-3 text-start font-medium">التاريخ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {quotes.map((quote) => (
                  <tr key={quote.id} className="hover:bg-surface-muted/60">
                    <td className="px-4 py-3">
                      <Link href={`/admin/quotes/${quote.number}`} className="font-medium text-brand hover:underline">
                        {quote.number}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <p>{quote.customer_name}</p>
                      <p className="text-xs text-ink-muted" dir="ltr">{quote.phone}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-ink-secondary">{quote.product_name}</td>
                    <td className="px-4 py-3">
                      <span className="badge">{QUOTE_STATUS_LABELS[quote.status]}</span>
                    </td>
                    <td className="px-4 py-3 text-xs whitespace-nowrap">
                      {quote.quoted_amount_cents !== null
                        ? formatMoney(quote.quoted_amount_cents)
                        : "—"}
                    </td>
                    <td className="px-4 py-3 text-xs text-ink-muted whitespace-nowrap">
                      {new Intl.DateTimeFormat("ar-EG", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      }).format(new Date(quote.created_at))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
