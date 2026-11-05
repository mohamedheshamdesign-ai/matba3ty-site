import Link from "next/link";
import { Search } from "lucide-react";
import { formatMoney } from "@/lib/money";
import {
  QUOTE_STATUSES,
  QUOTE_STATUS_LABELS,
  countQuotes,
  getConvertedOrderNumbers,
  listQuotes,
} from "@/lib/quotes";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 25;

const SORT_OPTIONS = [
  { value: "newest", label: "الأحدث" },
  { value: "oldest", label: "الأقدم" },
  { value: "number", label: "رقم العرض" },
  { value: "amount_desc", label: "القيمة: الأعلى" },
  { value: "amount_asc", label: "القيمة: الأدنى" },
] as const;

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

function pageNumber(value: string): number {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

export default async function AdminQuotesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const status = first(params.status);
  const query = first(params.q);
  const dateFrom = first(params.from);
  const dateTo = first(params.to);
  const sort = first(params.sort);
  const validStatus = QUOTE_STATUSES.includes(
    status as (typeof QUOTE_STATUSES)[number],
  )
    ? status
    : undefined;
  const validSort = SORT_OPTIONS.some((option) => option.value === sort)
    ? sort
    : undefined;

  const filters = {
    status: validStatus,
    query: query || undefined,
    dateFrom: dateFrom || undefined,
    dateTo: dateTo || undefined,
    sort: validSort,
  };

  const total = countQuotes(filters);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(pageNumber(first(params.page)), totalPages);
  const quotes = listQuotes({ ...filters, page, pageSize: PAGE_SIZE });
  const convertedNumbers = getConvertedOrderNumbers(
    quotes
      .map((quote) => quote.converted_order_id)
      .filter((id): id is string => Boolean(id)),
  );

  function href(overrides: Record<string, string | undefined>): string {
    const built = new URLSearchParams();
    const merged: Record<string, string | undefined> = {
      status: status || undefined,
      q: query || undefined,
      from: dateFrom || undefined,
      to: dateTo || undefined,
      sort: validSort,
      page: page > 1 ? String(page) : undefined,
      ...overrides,
    };
    for (const [key, value] of Object.entries(merged)) {
      if (value) built.set(key, value);
    }
    const string = built.toString();
    return string ? `/admin/quotes?${string}` : "/admin/quotes";
  }

  const hasFilters = Boolean(status || query || dateFrom || dateTo || sort);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">عروض الأسعار</h1>
        <p className="mt-1 text-sm text-ink-secondary">
          مراجعة طلبات العملاء وإرسال عرض السعر والرد.
        </p>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="التصفية حسب الحالة">
        <Link href={href({ status: undefined, page: "1" })} className={`badge ${!status ? "badge-strong" : "hover:border-line-strong"}`}>
          الكل
        </Link>
        {QUOTE_STATUSES.map((value) => (
          <Link
            key={value}
            href={href({ status: value, page: "1" })}
            className={`badge ${status === value ? "badge-strong" : "hover:border-line-strong"}`}
          >
            {QUOTE_STATUS_LABELS[value]}
          </Link>
        ))}
      </div>

      <form action="/admin/quotes" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="sm:col-span-2 lg:col-span-1">
          <label htmlFor="quote-search" className="label">
            بحث
          </label>
          <div className="flex gap-2">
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
          </div>
        </div>
        {status && <input type="hidden" name="status" value={status} />}
        <div>
          <label htmlFor="sort-filter" className="label">
            الترتيب
          </label>
          <select id="sort-filter" name="sort" className="field" defaultValue={sort || "newest"}>
            {SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="date-from" className="label">
            من تاريخ
          </label>
          <input
            id="date-from"
            name="from"
            type="date"
            className="field"
            defaultValue={dateFrom}
          />
        </div>
        <div>
          <label htmlFor="date-to" className="label">
            إلى تاريخ
          </label>
          <input
            id="date-to"
            name="to"
            type="date"
            className="field"
            defaultValue={dateTo}
          />
        </div>
        <div className="flex items-end gap-2">
          <button type="submit" className="btn-secondary">
            تطبيق
          </button>
          {hasFilters && (
            <Link href="/admin/quotes" className="btn-ghost">
              مسح
            </Link>
          )}
        </div>
      </form>

      <p className="text-xs text-ink-muted" aria-live="polite">
        عرض {quotes.length} من {total} عرض
        {totalPages > 1 ? ` · صفحة ${page} من ${totalPages}` : ""}
      </p>

      {quotes.length === 0 ? (
        <div className="card p-8 text-center text-sm text-ink-muted">
          {total === 0 && hasFilters ? (
            <>
              لا توجد عروض مطابقة للتصفية الحالية.{" "}
              <Link href="/admin/quotes" className="text-brand hover:underline">
                مسح التصفية
              </Link>
              .
            </>
          ) : (
            "لا توجد عروض سعر بعد."
          )}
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
                  <th className="px-4 py-3 text-start font-medium">التحويل</th>
                  <th className="px-4 py-3 text-start font-medium">التاريخ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {quotes.map((quote) => {
                  const awaitingAdmin =
                    quote.status === "new" || quote.status === "reviewing";
                  const awaitingCustomer = quote.status === "quoted";
                  const convertedNumber = quote.converted_order_id
                    ? convertedNumbers.get(quote.converted_order_id)
                    : undefined;
                  return (
                    <tr
                      key={quote.id}
                      className={`hover:bg-surface-muted/60 ${awaitingAdmin ? "bg-accent-gold/5" : ""}`}
                    >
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
                        <span className={`badge ${awaitingAdmin ? "badge-strong" : ""}`}>
                          {QUOTE_STATUS_LABELS[quote.status]}
                        </span>
                        {awaitingAdmin && (
                          <p className="mt-1 text-xs font-medium text-accent-gold">بانتظار الإدارة</p>
                        )}
                        {awaitingCustomer && (
                          <p className="mt-1 text-xs text-ink-muted">بانتظار رد العميل</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs whitespace-nowrap">
                        {quote.quoted_amount_cents !== null
                          ? formatMoney(quote.quoted_amount_cents)
                          : "—"}
                      </td>
                      <td className="px-4 py-3 text-xs whitespace-nowrap">
                        {convertedNumber ? (
                          <Link
                            href={`/admin/orders/${convertedNumber}`}
                            className="font-medium text-brand hover:underline"
                          >
                            {convertedNumber}
                          </Link>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-ink-muted whitespace-nowrap">
                        {new Intl.DateTimeFormat("ar-EG", {
                          dateStyle: "medium",
                          timeStyle: "short",
                        }).format(new Date(quote.created_at))}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {totalPages > 1 && (
            <nav
              className="flex items-center justify-between gap-3 border-t border-line px-4 py-3"
              aria-label="تصفح عروض الأسعار"
            >
              {page > 1 ? (
                <Link href={href({ page: String(page - 1) })} className="btn-ghost text-xs">
                  السابق
                </Link>
              ) : (
                <span className="btn-ghost text-xs opacity-40" aria-disabled>
                  السابق
                </span>
              )}
              <span className="text-xs text-ink-muted">
                صفحة {page} من {totalPages}
              </span>
              {page < totalPages ? (
                <Link href={href({ page: String(page + 1) })} className="btn-ghost text-xs">
                  التالي
                </Link>
              ) : (
                <span className="btn-ghost text-xs opacity-40" aria-disabled>
                  التالي
                </span>
              )}
            </nav>
          )}
        </div>
      )}
    </div>
  );
}
