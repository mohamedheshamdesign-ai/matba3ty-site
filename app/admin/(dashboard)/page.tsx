import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ClipboardList,
  Clock,
  MessageSquareText,
  PackageCheck,
  PackageOpen,
  PackageX,
  ShoppingCart,
  CheckCircle2,
  UserCheck,
  Wallet,
} from "lucide-react";
import { isProductDirectReady, listProducts } from "@/lib/catalog";
import { formatMoney } from "@/lib/money";
import {
  ORDER_STATUS_LABELS,
  listOrders,
} from "@/lib/orders";
import { QUOTE_STATUS_LABELS, listQuotes } from "@/lib/quotes";
import { getDashboardMetrics, listRecentActivity } from "@/lib/dashboard";
import { listPricingRules, validatePricingRule } from "@/lib/pricing/service";

export const dynamic = "force-dynamic";

export default function AdminDashboardPage() {
  const metrics = getDashboardMetrics();
  const { orders: orderMetrics, quotes: quoteMetrics, financials } = metrics;
  const recentOrders = listOrders({ limit: 5 });
  const recentQuotes = listQuotes({ limit: 5 });
  const activity = listRecentActivity(15);
  const products = listProducts({ includeInactive: true, limit: 200 });
  const rules = listPricingRules();

  const brokenDirect = products.filter((product) => {
    if (product.pricing_mode !== "direct" || !product.active) return false;
    if (!isProductDirectReady(product) || !product.pricing_rule_id) return true;
    return validatePricingRule(product.pricing_rule_id).length > 0;
  });

  const orderCards = [
    {
      label: "إجمالي الطلبات",
      value: String(orderMetrics.total),
      detail: `${orderMetrics.byStatus.new} جديد · ${orderMetrics.byStatus.confirmed} مؤكد`,
      icon: ClipboardList,
      href: "/admin/orders",
    },
    {
      label: "قيد التنفيذ",
      value: String(orderMetrics.byStatus.in_production),
      detail: "قيد التنفيذ فقط",
      icon: PackageOpen,
      href: "/admin/orders?status=in_production",
    },
    {
      label: "جاهز",
      value: String(orderMetrics.byStatus.ready),
      detail: "بانتظار التسليم",
      icon: PackageCheck,
      href: "/admin/orders?status=ready",
    },
    {
      label: "مكتمل",
      value: String(orderMetrics.byStatus.completed),
      detail: "تم تسليمه",
      icon: CheckCircle2,
      href: "/admin/orders?status=completed",
    },
    {
      label: "ملغي",
      value: String(orderMetrics.byStatus.cancelled),
      detail: "تم إلغاؤه",
      icon: PackageX,
      href: "/admin/orders?status=cancelled",
    },
  ] as const;

  const quoteCards = [
    {
      label: "إجمالي العروض",
      value: String(quoteMetrics.total),
      detail: `${quoteMetrics.byStatus.new} جديد`,
      icon: MessageSquareText,
      href: "/admin/quotes",
    },
    {
      label: "بانتظار رد الإدارة",
      value: String(quoteMetrics.awaitingAdmin),
      detail: "جديد + قيد المراجعة",
      icon: Clock,
      href: "/admin/quotes?status=new",
    },
    {
      label: "بانتظار رد العميل",
      value: String(quoteMetrics.awaitingCustomer),
      detail: "تم إرسال العرض",
      icon: UserCheck,
      href: "/admin/quotes?status=quoted",
    },
    {
      label: "مقبول",
      value: String(quoteMetrics.accepted),
      detail: "قابل للتحويل",
      icon: CheckCircle2,
      href: "/admin/quotes?status=accepted",
    },
    {
      label: "تم تحويله",
      value: String(quoteMetrics.converted),
      detail: "تحوّل إلى طلب",
      icon: ShoppingCart,
      href: "/admin/quotes?status=converted",
    },
  ] as const;

  const cards = [...orderCards, ...quoteCards];

  const hasRevenueData = financials.paymentRecordCount > 0;
  const moneyCards = [
    {
      label: "الإيرادات المدفوعة",
      value: hasRevenueData
        ? formatMoney(financials.paidRevenueCents)
        : "لا توجد بيانات",
      detail: hasRevenueData
        ? `${financials.confirmedPaymentCount} سجل دفع مؤكد`
        : "لا توجد سجلات دفع في قاعدة البيانات",
      icon: Wallet,
    },
    {
      label: "قيمة الطلبات غير المدفوعة بالكامل",
      value: formatMoney(financials.unpaidOrderValueCents),
      detail: `${financials.unpaidOrderCount} طلب (ليست إيرادات)`,
      icon: ClipboardList,
    },
    {
      label: "قيمة العروض المقبولة",
      value: formatMoney(financials.acceptedQuoteValueCents),
      detail: `${financials.acceptedQuoteCount} عرض (ليست إيرادات)`,
      icon: CheckCircle2,
    },
    {
      label: "قيمة العروض المعلقة",
      value: formatMoney(financials.pendingQuoteValueCents),
      detail: "عروض بسعر محدد ولم تُحسم بعد",
      icon: Clock,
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

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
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

      <section className="card p-5">
        <div>
          <h2 className="text-base font-semibold">الملخص المالي</h2>
          <p className="mt-0.5 text-xs leading-6 text-ink-muted">
            تُحسب الإيرادات فقط من سجلات الدفع المؤكدة. قيم الطلبات والعروض غير المدفوعة أو المقبولة
            ليست إيرادات ولا تُعرض على أنها كذلك.
          </p>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {moneyCards.map((card) => (
            <div key={card.label} className="rounded-lg bg-surface-muted p-4">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-ink-muted">{card.label}</p>
                <card.icon className="size-4 text-accent-cyan" aria-hidden />
              </div>
              <p className="mt-2 text-lg font-semibold text-brand">{card.value}</p>
              <p className="mt-0.5 text-xs text-ink-muted">{card.detail}</p>
            </div>
          ))}
        </div>
        {!hasRevenueData && (
          <p className="mt-4 rounded-md border border-accent-gold/40 bg-accent-gold/5 p-3 text-xs leading-6 text-ink-secondary">
            لا توجد أي سجلات دفع في قاعدة البيانات، لذلك لا يمكن عرض إيرادات مدفوعة موثوقة.
            قيمة الطلبات المكتملة ({formatMoney(financials.completedOrderValueCents)}) هي قيمة
            طلبات وليست إيرادات. عند إدخال سجلات دفع مؤكدة ستظهر هنا تلقائياً.
          </p>
        )}
        {financials.orderCurrencies.length > 1 && (
          <p className="mt-3 rounded-md border border-accent-gold/40 bg-accent-gold/5 p-3 text-xs leading-6 text-ink-secondary">
            تُجمّع المبالغ أعلاه عبر عملات متعددة ({financials.orderCurrencies.join("، ")})؛
            راجع كل طلب بعملته قبل اتخاذ قرارات مالية.
          </p>
        )}
      </section>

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
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold">آخر النشاط</h2>
          <Link href="/admin/audit" className="text-xs font-medium text-brand hover:underline">
            سجل النشاط الكامل
          </Link>
        </div>
        <p className="mt-0.5 text-xs text-ink-muted">
          من سجلات حالة الطلبات والعروض الفعلية. لا تشمل الملاحظات الداخلية.
        </p>
        {activity.length === 0 ? (
          <p className="mt-4 text-sm text-ink-muted">لا يوجد نشاط بعد.</p>
        ) : (
          <ol className="mt-3 divide-y divide-line">
            {activity.map((event) => {
              const detailHref =
                event.kind === "order"
                  ? `/admin/orders/${event.number}`
                  : `/admin/quotes/${event.number}`;
              const labels = event.kind === "order" ? ORDER_STATUS_LABELS : QUOTE_STATUS_LABELS;
              return (
                <li key={`${event.kind}-${event.id}`} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-3">
                  <span className="badge shrink-0">
                    {event.kind === "order" ? "طلب" : "عرض سعر"}
                  </span>
                  <Link href={detailHref} className="text-sm font-medium text-brand hover:underline">
                    {event.number}
                  </Link>
                  <span className="text-xs text-ink-muted">
                    {event.from_status
                      ? `${labels[event.from_status as keyof typeof labels] ?? event.from_status} ← `
                      : ""}
                    {labels[event.status as keyof typeof labels] ?? event.status}
                  </span>
                  <span className="text-xs text-ink-muted">
                    {event.actor_name || event.actor_email || "النظام / العميل"}
                  </span>
                  <time
                    className="ms-auto text-xs text-ink-muted"
                    dateTime={event.created_at}
                  >
                    {new Intl.DateTimeFormat("ar-EG", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    }).format(new Date(event.created_at))}
                  </time>
                </li>
              );
            })}
          </ol>
        )}
      </section>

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
