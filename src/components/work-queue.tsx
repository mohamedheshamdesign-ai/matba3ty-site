import { useState } from "react";
import { ArrowUpLeft, ClipboardList, FileCheck, ShoppingBag } from "lucide-react";
import type { adminState } from "@/lib/admin";
import { egp } from "@/lib/client";
import { statusLabels } from "@/lib/schema";

type Data = Awaited<ReturnType<typeof adminState>>;
type Order = Data["orders"][number];
export type QueueTarget = { status?: string; id?: string; search?: string };
type Open = (section: "orders" | "quotations" | "simulator" | "reports", target?: QueueTarget) => void;

function transferDue(order: Order) {
  return order.payment === "transfer" && order.receiptId && !order.paymentVerified &&
    order.status !== "cancelled" && order.status !== "delivered";
}

export function nextStep(order: Order, permissions: string[]) {
  if (order.paymentReversed) return "راجع الحسابات قبل استكمال الطلب. الدفع اتلغى أو المبلغ اترد";
  if (permissions.includes("finance") && transferDue(order)) return "راجع إيصال التحويل";
  if (!permissions.includes("orders")) return "راجع تفاصيل الدفع والإجمالي";
  switch (order.status) {
    case "new": return "راجع المواصفات وملفات التصميم";
    case "design_review":
      if (order.proof?.feedback) return "راجع تعديلات العميل وجهّز نسخة جديدة";
      return order.proof ? "في انتظار اعتماد العميل للمعاينة" : "جهّز معاينة لكل بنود الطلب";
    case "approved":
      if (!order.proof?.approvedAt) return "راجع اعتماد المعاينة قبل الطباعة";
      if (order.payment !== "cod" && !order.paymentVerified) return "انتظر تأكيد الدفع قبل الطباعة";
      return "راجع النسخة المعتمدة قبل بدء الطباعة";
    case "production": return "اتأكد من الجودة والكمية قبل التجهيز للشحن";
    case "ready": return "راجع بيانات التسليم قبل الشحن";
    case "shipped": return "اتأكد من وصول الطلب للعميل";
    case "delivered": return "اكتمل التسليم";
    case "cancelled": return "الطلب ملغي";
  }
}

const cairo = new Intl.DateTimeFormat("ar-EG", { timeZone: "Africa/Cairo", day: "numeric", month: "short", year: "numeric" });

export function WorkQueue({ data, open }: { data: Data; open: Open }) {
  const work = data.permissions.includes("orders");
  const finance = data.permissions.includes("finance");
  const [today] = useState(() => cairo.format(new Date()));
  const [day] = useState(() => new Intl.DateTimeFormat("sv-SE", {timeZone:"Africa/Cairo"}).format(new Date()));
  const [group, setGroup] = useState("all");
  const [limit, setLimit] = useState(6);
  const orders = data.orders.filter((order) => {
    if (["delivered", "cancelled"].includes(order.status)) return false;
    return work || (finance && transferDue(order));
  });
  const incoming = data.orders.filter((o) => cairo.format(new Date(o.createdAt)) === today).length;
  const tasks = orders.map((order) => {
    const status = order.status;
    const lane = finance && transferDue(order) ? "transfer" : status === "design_review" && order.proof?.feedback ? "revision" : status;
    return {
      lane, number: order.number, date: order.createdAt, name: order.customer?.name,
      overdue: !!order.job?.due && order.job.due < day && !["ready", "shipped"].includes(status),
      urgent: order.job?.priority === "urgent",
      label: statusLabels[status], next: nextStep(order, data.permissions), job:order.job,
      show: () => open("orders", { id: order.id }),
    };
  });
  const options = [
    ["all", "كل الطلبات المفتوحة"], ["urgent", "عاجلة"], ["overdue", "تأخر تجهيزها"], ["revision", "تعديلات العميل"], ["transfer", "مراجعة التحويل"],
    ["new", "طلبات جديدة"], ["design_review", "معاينات"], ["approved", "معتمدة"],
    ["production", "في الطباعة"], ["ready", "جاهزة"], ["shipped", "اتشحنت"],
  ];
  const matches = (task: typeof tasks[number], key: string) => key === "all" || task.lane === key ||
    (key === "urgent" && task.urgent) || (key === "overdue" && task.overdue);
  const visible = tasks.filter((task) => matches(task, group)).sort((a,b) =>
    Number(b.overdue) - Number(a.overdue) || Number(b.urgent) - Number(a.urgent) || a.date.localeCompare(b.date));
  const pending = data.quotations.filter((q) => q.status === "pending");
  const accepted = data.quotations.filter((q) => q.status === "accepted");
  return (
    <div className="work-board">
      {(work || finance) && <>
        <div className="today-strip">
          <span>النهارده · {today} بتوقيت القاهرة</span>
          <strong>طلبات وصلت النهارده {incoming}</strong>
        </div>
        {work && <button className="mobile-quote-summary" onClick={() => open("quotations", { status: "pending" })}>
          <ClipboardList aria-hidden="true" />
          <span>طلبات التسعير بانتظار المراجعة</span>
          <strong>{pending.length}</strong>
        </button>}
        <div className="work-columns">
          <section className="work-sheet">
            <div className="row between">
              <h2><FileCheck aria-hidden="true" />{work ? "متابعة التنفيذ" : "إيصالات للمراجعة"}</h2>
              <button className="text-link" onClick={() => open("orders")}>عرض كل الطلبات</button>
            </div>
            {work && <label className="work-filter">قائمة العمل
              <select value={group} onChange={(event) => { setGroup(event.target.value); setLimit(6); }}>
                {options.filter(([key]) => finance || key !== "transfer").map(([key, name]) => (
                  <option value={key} key={key}>{name} ({tasks.filter(t => matches(t,key)).length})</option>
                ))}
              </select>
            </label>}
            <small className="muted">{work && "المتأخر ثم العاجل، وبعدها "}الأقدم أولًا حسب وقت استلام الطلب</small>
            {!visible.length && <p role="status">مفيش طلبات في القائمة دي حاليًا.</p>}
            {visible.slice(0, limit).map((task) => (
              <button className="work-row" key={task.number} onClick={task.show}>
                <span><bdi>{task.number}</bdi>{task.name && <> · <bdi>{task.name}</bdi></>}</span>
                <strong>{task.next}</strong>
                {task.job && <small>{task.overdue && "متأخر · "}{task.urgent && "عاجل · "}{task.job.assignee} <bdi>{task.job.due}</bdi></small>}
                <small>{task.label} · <bdi>{cairo.format(new Date(task.date))}</bdi></small>
                <ArrowUpLeft aria-hidden="true" size={18} />
              </button>
            ))}
            {visible.length > limit && <button className="text-link" onClick={() => setLimit(limit + 6)}>عرض طلبات أكتر</button>}
          </section>
          {work && <section className="work-sheet offer-sheet">
            <h2><ClipboardList aria-hidden="true" />متابعة التسعير</h2>
            <button className="button secondary pending-quotes" onClick={() => open("quotations", { status: "pending" })}>طلبات بانتظار التسعير · {pending.length}</button>
            {pending.slice(-3).reverse().map((quote) => (
              <button className="work-row" key={quote.number} onClick={() => open("quotations", { search: quote.number })}>
                <span><bdi>{quote.number}</bdi> · <bdi>{quote.name}</bdi></span>
                <strong>{quote.items[0]?.title} · {quote.items.length} بنود</strong>
                <small>جهّز العرض · {cairo.format(new Date(quote.createdAt))}</small>
                <ArrowUpLeft aria-hidden="true" size={18} />
              </button>
            ))}
            <button className="text-link" onClick={() => open("quotations", { status: "accepted" })}>عروض مقبولة · {accepted.length}</button>
            <p className="muted">اتفق مع العميل على التنفيذ والدفع بعد القبول.</p>
          </section>}
        </div>
      </>}
      {data.report && <button className="report-link" onClick={() => open("reports")}>
        <ShoppingBag aria-hidden="true" />مبيعات الطلبات المسلّمة بدون شحن · كل الفترات <bdi>{egp(data.report.revenue)}</bdi>
      </button>}
      {data.permissions.includes("catalog") && <button className="text-link" onClick={() => open("simulator")}>اختبر تكلفة الطباعة وسعر البيع في المحاكي</button>}
      {!work && !finance && <p>اختار القسم اللي محتاجه من قائمة الإدارة.</p>}
    </div>
  );
}
