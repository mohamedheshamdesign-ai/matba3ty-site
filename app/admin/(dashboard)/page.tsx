import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ClipboardList,
  MessageSquareText,
  PackageCheck,
  Wallet,
} from "lucide-react";
import {
  isProductDirectReady,
  listProducts,
} from "@/lib/catalog";
import { formatMoney } from "@/lib/money";
import {
  ORDER_STATUS_LABELS,
  getOrderStats,
  listOrders,
} from "@/lib/orders";
import { QUOTE_STATUS_LABELS, listQuotes } from "@/lib/quotes";
import { listPricingRules, validatePricingRule } from "@/lib/pricing/service";

export const dynamic = "force-dynamic";

export default function AdminDashboardPage() {
  const stats = getOrderStats();
  const recentOrders = listOrders({ limit: 5 });
  const recentQuotes = listQuotes({ limit: 5 });
  const products = listProducts({ includeInactive: true, limit: 200 });
  const rules = listPricingRules();

  const brokenDirect = products.filter((product) => {
    if (product.pricing_mode !== "direct" || !product.active) return false;
    if (!isProductDirectReady(product) || !product.pricing_rule_id) return true;
    return validatePricingRule(product.pricing_rule_id).length > 0;
  });

  const cards = [
    {
      label: "إجمالي الطلبات",
      value: String(stats.total),
      detail: `${stats.newCount} طلب جديد`,
      icon: ClipboardList,
      href: "/admin/orders",
    },
    {
      label: "طلبات عرض السعر",
      value: String(stats.quotesNew),
      detail: "بانتظار المراجعة",
      icon: MessageSquareText,
      href: "/admin/quotes?status=new",
    },
    {
      label: "قيد التنفيذ",
      value: String(stats.inProduction),
      detail: "مؤكد / تنفيذ / جاهز",
      icon: PackageCheck,
      href: "/admin/orders",
    },
    {
      label: "مبيعات مكتملة",
      value: formatMoney(stats.revenueCents),
      detail: "الطلبات المكتملة فقط",
      icon: Wallet,
      href: "/admin/orders?status=completed",
    },
  ] as const;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">لوحة التحكم</h1>
        <p className="mt-1 text-sm text-ink-secondary">
          نظرة سريعة على الطلبات والعروض وحالة التسعير.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => (
          <Link key={card.label} href={card.href} className="card p-5 transition-colors hover:border-line-strong">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-ink-muted">{card.label}</p>
              <card.icon className="size-4 text-accent-cyan" aria-hidden />
            </div>
            <p className="mt-2 text-2xl font-semibold text-brand">{card.value}</p>
            <p className="mt-0.5 text-xs text-ink-muted">{card.detail}</p>
          </Link>
        ))}
      </div>

      {brokenDirect.length > 0 && (
        <div className="card border-accent-gold/40 bg-accent-gold/5 p-5">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-accent-gold" aria-hidden />
            <div>
              <h2 className="text-sm font-semibold">منتجات بسعر مباشر غير جاهزة</h2>
              <p className="mt-1 text-xs leading-6 text-ink-secondary">
                هذه المنتجات لن تعرض سعراً للعملاء حتى تنشر قاعدة تسعير مكتملة.
              </p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {brokenDirect.map((product) => (
                  <li key={product.id}>
                    <Link href={`/admin/products/${product.id}`} className="badge hover:border-line-strong">
                      {product.name_ar}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        <section className="card p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold">أحدث الطلبات</h2>
            <Link href="/admin/orders" className="text-xs font-medium text-brand hover:underline">
              عرض الكل
            </Link>
          </div>
          {recentOrders.length === 0 ? (
            <p className="mt-4 text-sm text-ink-muted">لا توجد طلبات بعد.</p>
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {recentOrders.map((order) => (
                <li key={order.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <Link href={`/admin/orders/${order.number}`} className="text-sm font-medium text-brand hover:underline">
                      {order.number}
                    </Link>
                    <p className="truncate text-xs text-ink-muted">
                      {order.customer_name} · {formatMoney(order.total_cents, order.currency)}
                    </p>
                  </div>
                  <span className="badge shrink-0">{ORDER_STATUS_LABELS[order.status]}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold">أحدث عروض الأسعار</h2>
            <Link href="/admin/quotes" className="text-xs font-medium text-brand hover:underline">
              عرض الكل
            </Link>
          </div>
          {recentQuotes.length === 0 ? (
            <p className="mt-4 text-sm text-ink-muted">لا توجد طلبات عرض سعر بعد.</p>
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {recentQuotes.map((quote) => (
                <li key={quote.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <Link href={`/admin/quotes/${quote.number}`} className="text-sm font-medium text-brand hover:underline">
                      {quote.number}
                    </Link>
                    <p className="truncate text-xs text-ink-muted">
                      {quote.customer_name} · {quote.product_name}
                    </p>
                  </div>
                  <span className="badge shrink-0">{QUOTE_STATUS_LABELS[quote.status]}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">ملخص التسعير</h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              {rules.filter((rule) => rule.status === "published").length} قاعدة منشورة من{" "}
              {rules.length}
            </p>
          </div>
          <Link href="/admin/pricing" className="btn-secondary text-xs">
            إدارة التسعير
            <ArrowLeft className="size-3.5" aria-hidden />
          </Link>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg bg-surface-muted p-3">
            <p className="text-xs text-ink-muted">منتجات مباشرة</p>
            <p className="mt-1 text-lg font-semibold">
              {products.filter((product) => product.pricing_mode === "direct").length}
            </p>
          </div>
          <div className="rounded-lg bg-surface-muted p-3">
            <p className="text-xs text-ink-muted">منتجات عرض سعر</p>
            <p className="mt-1 text-lg font-semibold">
              {products.filter((product) => product.pricing_mode === "quote").length}
            </p>
          </div>
          <div className="rounded-lg bg-surface-muted p-3">
            <p className="text-xs text-ink-muted">تحتاج مراجعة</p>
            <p className="mt-1 text-lg font-semibold">{brokenDirect.length}</p>
          </div>
        </div>
      </section>
    </div>
  );
}
