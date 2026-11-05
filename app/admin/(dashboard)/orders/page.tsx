import Link from "next/link";
import { Search } from "lucide-react";
import { formatMoney } from "@/lib/money";
import {
  ORDER_STATUSES,
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  countOrders,
  listOrders,
} from "@/lib/orders";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 25;

const SORT_OPTIONS = [
  { value: "newest", label: "الأحدث" },
  { value: "oldest", label: "الأقدم" },
  { value: "number", label: "رقم الطلب" },
  { value: "total_desc", label: "الإجمالي: الأعلى" },
  { value: "total_asc", label: "الإجمالي: الأدنى" },
] as const;

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

function pageNumber(value: string): number {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

export default async function AdminOrdersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const status = first(params.status);
  const query = first(params.q);
  const paymentStatus = first(params.payment);
  const dateFrom = first(params.from);
  const dateTo = first(params.to);
  const sort = first(params.sort);
  const validStatus = ORDER_STATUSES.includes(
    status as (typeof ORDER_STATUSES)[number],
  )
    ? status
    : undefined;
  const validPayment = paymentStatus in PAYMENT_STATUS_LABELS ? paymentStatus : undefined;
  const validSort = SORT_OPTIONS.some((option) => option.value === sort)
    ? sort
    : undefined;

  const filters = {
    status: validStatus,
    paymentStatus: validPayment,
    query: query || undefined,
    dateFrom: dateFrom || undefined,
    dateTo: dateTo || undefined,
    sort: validSort,
  };

  const total = countOrders(filters);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(pageNumber(first(params.page)), totalPages);
  const orders = listOrders({ ...filters, page, pageSize: PAGE_SIZE });

  function href(overrides: Record<string, string | undefined>): string {
    const built = new URLSearchParams();
    const merged: Record<string, string | undefined> = {
      status: status || undefined,
      q: query || undefined,
      payment: paymentStatus || undefined,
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
    return string ? `/admin/orders?${string}` : "/admin/orders";
  }

  const hasFilters = Boolean(
    status || query || paymentStatus || dateFrom || dateTo || sort,
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">الطلبات</h1>
        <p className="mt-1 text-sm text-ink-secondary">
          متابعة الطلبات وحالات التنفيذ والدفع.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="التصفية حسب الحالة">
        <Link
          href={href({ status: undefined, page: "1" })}
          className={`badge ${!status ? "badge-strong" : "hover:border-line-strong"}`}
        >
          الكل
        </Link>
        {ORDER_STATUSES.map((value) => (
          <Link
            key={value}
            href={href({ status: value, page: "1" })}
            className={`badge ${status === value ? "badge-strong" : "hover:border-line-strong"}`}
          >
            {ORDER_STATUS_LABELS[value]}
          </Link>
        ))}
      </div>

      <form action="/admin/orders" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="sm:col-span-2 lg:col-span-1">
          <label htmlFor="order-search" className="label">
            بحث
          </label>
          <div className="flex gap-2">
            <input
              id="order-search"
              name="q"
              type="search"
              defaultValue={query}
              className="field"
              placeholder="رقم الطلب، الاسم، أو الهاتف"
            />
            <button type="submit" className="btn-secondary shrink-0">
              <Search className="size-4" aria-hidden />
              بحث
            </button>
          </div>
        </div>
        {status && <input type="hidden" name="status" value={status} />}
        <div>
          <label htmlFor="payment-filter" className="label">
            حالة الدفع
          </label>
          <select id="payment-filter" name="payment" className="field" defaultValue={paymentStatus}>
            <option value="">كل الحالات</option>
            {Object.entries(PAYMENT_STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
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
            <Link href="/admin/orders" className="btn-ghost">
              مسح
            </Link>
          )}
        </div>
      </form>

      <p className="text-xs text-ink-muted" aria-live="polite">
        عرض {orders.length} من {total} طلب
        {totalPages > 1 ? ` · صفحة ${page} من ${totalPages}` : ""}
      </p>

      {orders.length === 0 ? (
        <div className="card p-8 text-center text-sm text-ink-muted">
          {total === 0 && hasFilters ? (
            <>
              لا توجد طلبات مطابقة للتصفية الحالية.{" "}
              <Link href="/admin/orders" className="text-brand hover:underline">
                مسح التصفية
              </Link>
              .
            </>
          ) : (
            "لا توجد طلبات بعد."
          )}
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface-muted text-xs text-ink-muted">
                <tr>
                  <th className="px-4 py-3 text-start font-medium">الطلب</th>
                  <th className="px-4 py-3 text-start font-medium">العميل</th>
                  <th className="px-4 py-3 text-start font-medium">الإجمالي</th>
                  <th className="px-4 py-3 text-start font-medium">الحالة</th>
                  <th className="px-4 py-3 text-start font-medium">الدفع</th>
                  <th className="px-4 py-3 text-start font-medium">التاريخ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {orders.map((order) => (
                  <tr key={order.id} className="hover:bg-surface-muted/60">
                    <td className="px-4 py-3">
                      <Link href={`/admin/orders/${order.number}`} className="font-medium text-brand hover:underline">
                        {order.number}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <p>{order.customer_name}</p>
                      <p className="text-xs text-ink-muted" dir="ltr">{order.phone}</p>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {formatMoney(order.total_cents, order.currency)}
                    </td>
                    <td className="px-4 py-3">
                      <span className="badge">{ORDER_STATUS_LABELS[order.status]}</span>
                    </td>
                    <td className="px-4 py-3 text-xs text-ink-muted">
                      {PAYMENT_STATUS_LABELS[order.payment_status] || order.payment_status}
                    </td>
                    <td className="px-4 py-3 text-xs text-ink-muted whitespace-nowrap">
                      {new Intl.DateTimeFormat("ar-EG", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      }).format(new Date(order.created_at))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {totalPages > 1 && (
            <nav
              className="flex items-center justify-between gap-3 border-t border-line px-4 py-3"
              aria-label="تصفح الطلبات"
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
