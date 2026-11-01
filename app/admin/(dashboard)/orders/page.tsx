import Link from "next/link";
import { Search } from "lucide-react";
import { formatMoney } from "@/lib/money";
import {
  ORDER_STATUSES,
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  listOrders,
} from "@/lib/orders";

export const dynamic = "force-dynamic";

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

export default async function AdminOrdersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const status = first(params.status);
  const query = first(params.q);
  const orders = listOrders({
    status: ORDER_STATUSES.includes(status as (typeof ORDER_STATUSES)[number])
      ? status
      : undefined,
    query: query || undefined,
    limit: 100,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">الطلبات</h1>
        <p className="mt-1 text-sm text-ink-secondary">
          متابعة الطلبات وحالات التنفيذ والدفع.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Link
          href="/admin/orders"
          className={`badge ${!status ? "badge-strong" : "hover:border-line-strong"}`}
        >
          الكل
        </Link>
        {ORDER_STATUSES.map((value) => (
          <Link
            key={value}
            href={`/admin/orders?status=${value}${query ? `&q=${encodeURIComponent(query)}` : ""}`}
            className={`badge ${status === value ? "badge-strong" : "hover:border-line-strong"}`}
          >
            {ORDER_STATUS_LABELS[value]}
          </Link>
        ))}
      </div>

      <form action="/admin/orders" className="flex max-w-lg gap-2">
        {status && <input type="hidden" name="status" value={status} />}
        <label htmlFor="order-search" className="sr-only">
          بحث في الطلبات
        </label>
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
      </form>

      {orders.length === 0 ? (
        <div className="card p-8 text-center text-sm text-ink-muted">
          لا توجد طلبات مطابقة.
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
        </div>
      )}
    </div>
  );
}
