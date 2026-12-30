import { useEffect, useMemo, useState } from "react";
import { ArrowUpLeft, CalendarClock, ClipboardList, FileCheck, FileText, MessageCircle, Tag } from "lucide-react";
import { AdminLink } from "./admin-link";
import type { Action } from "./admin";
import { NeedFollowUp } from "./order-run";
import { OverviewNumbers } from "./overview-numbers";
import type { adminState } from "@/lib/admin";
import { counted, egp, productsCount } from "@/lib/client";
import type { ShopConfig } from "@/lib/schema";
import { leadStage, leadStageName } from "@/lib/lead-status";
import { statusLabels, statusName } from "@/lib/order-status";
import { priceApprovalSummary, priceStateHeadline } from "@/lib/price-approval";

type Data = Awaited<ReturnType<typeof adminState>>;
type Order = Data["orders"][number];
export type QueueTarget = { status?: string; id?: string; search?: string };
type Open = (section: "leads" | "orders" | "quotations" | "production" | "simulator" | "reports" | "products" | "prices" | "papers" | "finishing" | "sizes" | "machines" | "shipping", target?: QueueTarget) => void;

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
      if (!["cod","whatsapp"].includes(order.payment) && !order.paymentVerified) return "انتظر تأكيد الدفع قبل الطباعة";
      return "راجع النسخة المعتمدة قبل بدء الطباعة";
    case "production": return order.job?.checked ? 'اتأكد إن الطلب جاهز وغيّر حالته' : "اتأكد من الجودة والكمية قبل ما الطلب يبقى جاهز";
    case "ready": return order.delivery === "pickup" ? "كلّم العميل ييجي يستلم" : "سلّمه للشحن";
    case "shipped": return "اتأكد من وصول الطلب للعميل";
    case "delivered": return "اكتمل التسليم";
    case "cancelled": return "الطلب ملغي";
  }
}

const cairo = new Intl.DateTimeFormat("ar-EG-u-nu-latn", { timeZone: "Africa/Cairo", day: "numeric", month: "short", year: "numeric" });

/** A production day «2026-12-31», or a moment, as people say it. */
const dayMonth = new Intl.DateTimeFormat("ar-EG-u-nu-latn", { timeZone: "Africa/Cairo", day: "numeric", month: "long" });
const dueDay = (day: string) => dayMonth.format(new Date(`${day}T12:00:00Z`));
const clock = new Intl.DateTimeFormat("ar-EG-u-nu-latn", { timeZone: "Africa/Cairo", hour: "numeric", minute: "2-digit" });

const dayKey = new Intl.DateTimeFormat('sv-SE', {timeZone:'Africa/Cairo'});
const actionIcons = { leads: MessageCircle, quotes: FileText, due: CalendarClock, prices: Tag };
export function WorkQueue({ data, open, production, config, action, busy }: { data: Data; open: Open; production:boolean; config?: ShopConfig; action: Action; busy: boolean }) {
  const work = data.permissions.includes("orders");
  const finance = data.permissions.includes("finance");
  const [day,setDay] = useState(()=>dayKey.format(new Date()));
  useEffect(()=>{
    const refresh=()=>setDay(dayKey.format(new Date()));
    const timer=window.setInterval(refresh,60000);
    window.addEventListener('focus',refresh);
    return ()=>{window.clearInterval(timer);window.removeEventListener('focus',refresh);};
  },[]);
  const [query,setQuery]=useState('');
  const [assigned,setAssigned]=useState('');
  const today=cairo.format(new Date(`${day}T12:00:00Z`));
  const [group, setGroup] = useState("all");
  const [limit, setLimit] = useState(6);
  const [lastOpened,setLastOpened]=useState('');
  const tasks = useMemo(() => {
  const orders = [...new Map(data.orders.map((order) => [order.id, order])).values()];
  return orders.filter((order) => {
    if (order.status==='cancelled' && !(finance && order.paymentReversed)) return false;
    return work || (finance && (transferDue(order) || order.paymentReversed));
  }).map((order) => {
    const status = order.status;
    const job = work ? order.job : undefined;
    const preparing = !['ready','shipped','delivered','cancelled'].includes(status);
    const overdue = !!job?.due && job.due < day && preparing;
    const urgent = job?.priority === "urgent";
    const tags = new Set<string>();
    if ((status!=='delivered' && status!=='cancelled') || (!work && order.paymentReversed)) tags.add('all');
    if (finance && order.paymentReversed) tags.add('hold');
    if (work) {
      tags.add(status);
      if (status==='new' && dayKey.format(new Date(order.createdAt))===day) tags.add('incoming');
      if (status==='design_review' && order.proof?.feedback) tags.add('revision');
      if (status==='design_review' && order.proof && !order.proof.feedback) tags.add('waiting');
      if (status==='new' || (status==='design_review' && (!order.proof || order.proof.feedback))) tags.add('artwork');
      if (preparing && !job?.assignee) tags.add('unassigned');
      if (preparing && job?.due===day) tags.add('due');
      if (preparing && job?.due && job.due>day) tags.add('upcoming');
      if (status==='production' && (!job?.checked || (order.lines.length>1 && job.items?.filter(item=>item==='finished').length!==order.lines.length))) tags.add('quality');
      if (status==='approved' && order.proof?.approvedAt && !order.paymentReversed && (['cod','whatsapp'].includes(order.payment)||order.paymentVerified)) tags.add('eligible');
      if (order.paymentReversed && status!=='delivered') tags.add('hold');
    }
    if (finance && transferDue(order)) tags.add("transfer");
    if (overdue) tags.add("overdue");
    if (urgent && status!=='delivered' && status!=='cancelled') tags.add("urgent");
    const product=order.lines[0]?.productName;
    const search=[order.number,order.customer?.name,order.customer?.phone,job?.assignee,...order.lines.map(l=>l.productName)].join(' ').toLowerCase();
    return {
      product, search, count:order.lines.length, qualityStage:['production','ready','shipped','delivered'].includes(status),
      proof:order.proof?.approvedAt?'معاينة معتمدة':order.proof?.feedback?'مطلوب تعديل':order.proof?'بانتظار الاعتماد':'بدون معاينة',
      id: order.id, number: order.number, date: order.createdAt, name: work ? order.customer?.name : undefined,
      tags, overdue, urgent, job, label: statusName(order), next: nextStep(order, data.permissions),
    };
  });
  }, [data, work, finance, day]);
  const options = useMemo(() => ([
    ["all", "كل الطلبات المفتوحة"], ["urgent", "عاجلة"], ["overdue", "تأخر تجهيزها"], ["revision", "تعديلات العميل"], ["transfer", "مراجعة التحويل"],
    ["new", "طلبات جديدة"], ["design_review", "معاينات"], ["approved", "معتمدة"],
    ["production", "في الطباعة"], ["ready", statusLabels.ready], ["shipped", statusLabels.shipped],
    ['incoming','جديدة اليوم'],['due','تجهيز اليوم'],['upcoming','مواعيد قادمة'],['unassigned','بدون مسؤول'],['artwork','مراجعة التصميم'],['waiting','بانتظار اعتماد العميل'],['eligible','جاهزة للطباعة'],['quality','مراجعة الجودة'],['hold','مراجعة الدفع'],['delivered','تم التسليم'],
  ] as [string, string][]).filter(([key]) => finance || key !== "transfer"), [finance]);
  const activeGroup = work && options.some(([key]) => key === group) ? group : "all";
  const staff=useMemo(()=>[...new Set(tasks.map(t=>t.job?.assignee).filter(Boolean))],[tasks]);
  const filtered=useMemo(()=>tasks.filter(t=>(!assigned || t.job?.assignee===assigned) && t.search.includes(query.trim().toLowerCase())),[tasks,assigned,query]);
  const visible = useMemo(()=>filtered.filter((task) => task.tags.has(activeGroup)).sort((a,b) =>
    Number(b.overdue)-Number(a.overdue) || Number(b.tags.has('due'))-Number(a.tags.has('due')) ||
    Number(b.urgent)-Number(a.urgent) || (a.job?.due || '9999').localeCompare(b.job?.due || '9999') || a.date.localeCompare(b.date)),[filtered,activeGroup]);
  const tagCounts=useMemo(()=>{const counts=new Map<string,number>();for(const task of tasks)for(const tag of task.tags)counts.set(tag,(counts.get(tag)??0)+1);return counts;},[tasks]);
  const filteredCounts=useMemo(()=>{const counts=new Map<string,number>();for(const task of filtered)for(const tag of task.tags)counts.set(tag,(counts.get(tag)??0)+1);return counts;},[filtered]);
  const shown=Math.max(limit,visible.findIndex(t=>t.id===lastOpened)+1);
  function choose(key:string){setGroup(key);setQuery('');setAssigned('');setLimit(6);setLastOpened('');}
  const pending = useMemo(()=>data.quotations.filter((q) => q.status === "pending"),[data.quotations]);
  const leads = data.permissions.includes("leads") ? (data.whatsappLeads ?? []) : [];
  const freshLeads = leads.filter((lead) => lead.status === "new");
  const todayLeads = leads.filter((lead) => dayKey.format(new Date(lead.createdAt)) === day);
  const accepted = useMemo(()=>data.quotations.filter((q) => q.status === "accepted"),[data.quotations]);
  // Action center: the few things that need the owner now, nothing else.
  const overdueCount = tagCounts.get('overdue') ?? 0;
  const dueCount = tagCounts.get('due') ?? 0;
  const priceSummary = config ? priceApprovalSummary(config) : undefined;
  const pricesPending = Boolean(config && !config.settings.pricesVerified);
  const actions: { key: "leads" | "quotes" | "due" | "prices"; count: number; label: string; hint: string; go: () => void }[] = [];
  if (!production) {
    if (data.permissions.includes("leads"))
      actions.push({ key: "leads", count: freshLeads.length, label: "طلبات واتساب جديدة", hint: "تابعهم قبل ما يبردوا", go: () => open("leads") });
    if (work)
      actions.push({ key: "quotes", count: pending.length, label: "عروض بانتظار التسعير", hint: "جهّز السعر وابعت", go: () => open("quotations", { status: "pending" }) });
    if (work)
      actions.push({ key: "due", count: overdueCount + dueCount, label: "تجهيز النهاردة أو متأخر", hint: overdueCount ? `منهم ${overdueCount} متأخر — افتح الإنتاج` : "مواعيد التجهيز في شاشة الإنتاج", go: () => open("production") });
    // Count and label describe the same products (price-approval states):
    // missing + preliminary base prices, or the one policy decision left.
    if (priceSummary && priceSummary.states.activeProducts > 0 &&
        (priceSummary.states.needsAttention > 0 ||
         (pricesPending && priceSummary.states.base.shown > 0)))
      actions.push({
        key: "prices",
        count: priceSummary.states.needsAttention > 0 ? priceSummary.states.needsAttention : 1,
        label: priceSummary.states.confirmation.missing > 0
          ? "منتجات من غير سعر"
          : priceSummary.states.base.preliminary > 0
            ? "سعر أساسي لسه مبدئي"
            : priceStateHeadline(priceSummary.states),
        hint: "راجعها واحد واحد في مراجعة الأسعار",
        go: () => open("prices"),
      });
  }
  const calm = actions.every((action) => action.count === 0);
  return (
    <div className="work-board">
      {!production && (
        <section className="action-center" aria-labelledby="action-center-title">
          <h2 id="action-center-title">إيه اللي محتاجك دلوقتي؟</h2>
          <div className="action-cards">
            {actions.map(({ key, count, label, hint, go }) => {
              const Icon = actionIcons[key];
              return (
                <button key={key} type="button" className="action-card" data-tone={key} data-empty={count === 0 || undefined} onClick={go}>
                  <span className="action-icon"><Icon size={20} aria-hidden="true" /></span>
                  <strong>{count}</strong>
                  <span>{label}</span>
                  <small>{count > 0 ? hint : "كله تمام"}</small>
                </button>
              );
            })}
          </div>
          {calm && <p className="muted" role="status">مفيش حاجة مستعجلة دلوقتي.</p>}
        </section>
      )}
      {(work || finance) && <>
        {work && production && <div className="queue-links">
          {[['overdue','متأخر'],['due','تجهيز اليوم'],['upcoming','مواعيد قادمة'],['unassigned','بدون مسؤول'],['quality','مراجعة الجودة'],['eligible','جاهز للطباعة']].map(([key,title])=>
              <button key={key} data-queue={key} aria-pressed={group===key && !query && !assigned} onClick={()=>choose(key)}>{title} <strong>{tagCounts.get(key) ?? 0}</strong></button>)}
        </div>}
        <div className="work-columns daily-work">
          <section className="work-sheet">
            <div className="row between">
              <h2><FileCheck aria-hidden="true" />{work ? production ? 'مواعيد التجهيز' : "طابور التشغيل اليوم" : "مدفوعات للمراجعة"}</h2>
              <button className="text-link" onClick={() => open("orders")}>عرض كل الطلبات</button>
            </div>
            {work && production && <div className="queue-filters">
              <label>بحث<input type="search" placeholder="طلب، عميل، منتج أو مسؤول" value={query} onChange={event=>{setQuery(event.target.value);setLimit(6);}}/></label>
              <label className="work-filter">قائمة العمل
              <select value={activeGroup} onChange={(event) => { setGroup(event.target.value); setLimit(6); }}>
                {options.map(([key, name]) => (
                  <option value={key} key={key}>{name} ({filteredCounts.get(key) ?? 0})</option>
                ))}
              </select>
              </label>
              <label>المسؤول<select value={assigned} onChange={event=>{setAssigned(event.target.value);setLimit(6);}}><option value="">الكل</option>{staff.map(name=><option key={name}>{name}</option>)}</select></label>
              <button className="text-link" onClick={()=>choose('all')}>عرض الكل</button>
            </div>}
            <small className="muted" role="status">{production ? `${visible.length} نتيجة` : `${visible.length ? counted(visible.length, "طلب واحد مفتوح", "طلبين مفتوحين", "طلبات مفتوحة", "طلب مفتوح") : "مفيش طلبات مفتوحة"}، المتأخر واللي تجهيزه النهاردة الأول`} · {today} بتوقيت القاهرة</small>
            {!visible.length && <p role="status">{production ? "مفيش طلبات في القائمة دي حاليًا." : "مفيش طلبات مفتوحة دلوقتي."}</p>}
            {visible.slice(0, shown).map((task) => (
              <AdminLink className="work-row task-row" data-work-id={task.id} key={task.id} to={{ tab: "orders", record: task.number }} go={() => {setLastOpened(task.id);open("orders", { id: task.id });}}>
                <span className="task-date" data-late={task.overdue}>{task.overdue ? 'متأخر' : task.tags.has('due') ? 'اليوم' : work ? 'التجهيز' : 'تاريخ الطلب'}{task.urgent && ' · عاجل'} <bdi>{work ? task.job?.due ? dueDay(task.job.due) : 'غير محدد' : cairo.format(new Date(task.date))}</bdi></span>
                <span className="task-summary"><bdi className="task-number">{task.number}</bdi> · <span className="task-product">{task.product}</span>{task.count>1 && <bdi className="task-count"> +{task.count-1}</bdi>}{task.name && <bdi className="task-customer">{task.name}</bdi>}</span>
                <strong className="task-next">{task.next}{work && (production || task.tags.has('revision')) && <small>{task.proof}{task.qualityStage && (task.job?.checked?' · تم فحص الجودة':' · الجودة لم تُراجع')}</small>}</strong>
                <span className="task-status">{task.label}{work && <bdi>{task.job?.assignee || 'بدون مسؤول'}</bdi>}</span>
                <ArrowUpLeft className="task-arrow" aria-hidden="true" size={18} />
              </AdminLink>
            ))}
            {visible.length > shown && <button className="text-link" onClick={() => setLimit(shown + 6)}>عرض طلبات أكتر</button>}
          </section>
          {work && !production && <section className="work-sheet offer-sheet">
            <h2><ClipboardList aria-hidden="true" />متابعة التسعير</h2>
            {pending.slice(-3).reverse().map((quote) => (
              <AdminLink className="work-row" key={quote.number} to={{ tab: "quotations", record: quote.number }} go={() => open("quotations", { search: quote.number })}>
                <span><bdi>{quote.number}</bdi> · <bdi>{quote.name}</bdi></span>
                <strong>{quote.items[0]?.title}{quote.items.length > 1 && ` · ${counted(quote.items.length, "", "بندين", "بنود", "بند")}`}</strong>
                <small>جهّز العرض · {cairo.format(new Date(quote.createdAt))}</small>
                <ArrowUpLeft aria-hidden="true" size={18} />
              </AdminLink>
            ))}
            <button className="text-link" onClick={() => open("quotations", { status: "accepted" })}>عروض مقبولة · {accepted.length}</button>
            <p className="muted">اتفق مع العميل على التنفيذ والدفع بعد القبول.</p>
          </section>}
        </div>
      </>}
      {!production && <NeedFollowUp rows={data.followUps} action={action} busy={busy} open={open} />}
      {!production && data.permissions.includes("leads") && (
        <section className="work-sheet whatsapp-queue" aria-label="طلبات واتساب">
          <div className="row between">
            <h2>آخر طلبات واتساب</h2>
            <small className="muted">{todayLeads.length} النهاردة · {leads.length} إجمالي المسجل</small>
            <button className="text-link" onClick={() => open("leads")}>عرض الكل</button>
          </div>
          {!leads.length ? (
            <p className="admin-empty" role="status">لسه مفيش ضغطات واتساب متسجلة. أول عميل يدوس «أكد على واتساب» هيظهر هنا.</p>
          ) : (
            <div className="admin-table-wrap">
              <table className="admin-table home-leads">
                <thead><tr><th>المنتج</th><th>العميل</th><th>الكمية</th><th>السعر</th><th>الحالة</th><th>الوقت</th></tr></thead>
                <tbody>
                  {leads.slice(0, 6).map((lead) => (
                    <tr key={lead.id}>
                      <td data-label="المنتج">
                        <button type="button" className="cell-link" onClick={() => open("leads")}>{lead.productName || "استفسار عام"}</button>
                      </td>
                      <td data-label="العميل" data-empty={!lead.customerName || undefined}><bdi>{lead.customerName || "—"}</bdi></td>
                      <td data-label="الكمية" data-empty={(!lead.quantity && !lead.lines) || undefined}>{lead.quantity ? `× ${lead.quantity}` : lead.lines ? `${lead.lines.length} منتجات` : "—"}</td>
                      <td data-label="السعر">{lead.shownPrice ? <bdi>{egp(lead.shownPrice)}</bdi> : "على واتساب"}{lead.preliminaryPrice && <small> مبدئي</small>}</td>
                      <td data-label="الحالة"><span className="lead-status" data-status={leadStage(lead.status)}>{leadStageName(lead.status)}</span></td>
                      <td data-label="الوقت">{(dayKey.format(new Date(lead.createdAt)) === day ? clock : dayMonth).format(new Date(lead.createdAt))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <small className="muted">الضغطة على واتساب استفسار للمتابعة، مش طلب مؤكد ولا بيع.</small>
        </section>
      )}
      {!production && (finance || data.permissions.includes("marketing")) &&
        <OverviewNumbers openProduct={config ? (id) => open("products", { id }) : undefined} />}
      {!work && !finance && <p>اختار القسم اللي محتاجه من قائمة الإدارة.</p>}
    </div>
  );
}

/** What is still missing before every price can be worked out by itself.
 * Lives beside the price centre, away from the daily home screen. */
export function SalesReadiness({ config, open }: { config: ShopConfig; open: Open }) {
  const priceSummary = priceApprovalSummary(config);
  // Readiness, grouped by consequence. Counts come from the same
  // price-approval states as the action card and price centre, and
  // an empty master list is a gap — never «كله متسعّر».
  const t = priceSummary.states.technical;
  type Row = { label: string; state: string; ok: boolean; section: Parameters<Open>[0] };
  const blocking: Row[] = [
    { label: "الورق", ok: t.papersTotal > 0 && t.papersUnpriced === 0,
      state: t.papersTotal === 0 ? "فاضي — مفيش ورق متسعّر" : t.papersUnpriced ? `${t.papersUnpriced} من ${t.papersTotal} لسه مش متسعّر` : "كله متسعّر", section: "papers" },
    { label: "التشطيب", ok: t.finishingTotal > 0 && t.finishingUnpriced === 0,
      state: t.finishingTotal === 0 ? "فاضي — مفيش تشطيب متسعّر" : t.finishingUnpriced ? `${t.finishingUnpriced} من ${t.finishingTotal} لسه مش متسعّر` : "كله متسعّر", section: "finishing" },
    { label: "المقاسات", ok: !t.sizesMissing,
      state: t.sizesMissing ? "فاضية — التسعير الأوتوماتيك محتاج مقاسات" : `${config.sizes.length} مقاس`, section: "sizes" },
    { label: "الماكينات", ok: !t.machinesMissing,
      state: t.machinesMissing ? "فاضية — تكلفة الطباعة مش هتتحسب بدقة" : `${config.machines.length} ماكينة`, section: "machines" },
  ];
  const improving: Row[] = [
    { label: "الشحن", ok: !priceSummary.states.confirmation.shippingUnconfirmed,
      state: priceSummary.states.confirmation.shippingUnconfirmed
        ? "مفيش منطقة شحن مفعّلة — الشحن يتم تأكيده حسب المحافظة والعنوان على واتساب"
        : `${config.shipping.filter((zone) => zone.enabled).length} منطقة مفعّلة`, section: "shipping" },
  ];
  const productsOk = priceSummary.missing.length === 0 && priceSummary.states.activeProducts > 0;
  const gaps = [...blocking, ...improving].filter((row) => !row.ok).length + (productsOk ? 0 : 1) + (priceSummary.states.needsAttention > 0 ? 1 : 0);
  const rowButton = (row: Row) => (
    <button className="work-row" key={row.label} onClick={() => open(row.section)}>
      <span><strong>{row.label}</strong></span>
      <span>{row.state}</span>
      <small>افتح القسم وصلّح</small>
    </button>
  );
  const group = (title: string, rows: Row[], note: string) => {
    const openRows = rows.filter((row) => !row.ok);
    const doneRows = rows.filter((row) => row.ok);
    return (
      <div className="readiness-group" key={title}>
        <h3>{title}</h3>
        <p className="muted">{note}</p>
        {openRows.map(rowButton)}
        {doneRows.length > 0 && (
          <details className="readiness-done">
            <summary>اللي جاهز هنا ({doneRows.length})</summary>
            <div className="readiness-done-rows">{doneRows.map(rowButton)}</div>
          </details>
        )}
      </div>
    );
  };
  return (
    <details className="work-sheet home-details readiness-details" aria-label="جاهزية البيع">
      <summary>
        <span>جاهزية البيع{gaps ? ` — ${gaps} حاجة ناقصة` : " — كله جاهز"}</span>
        <small>افتح عشان تشوف الناقص وتصلّحه</small>
      </summary>
      <div className="home-details-body">
      <p className="muted">الناقص مش بيوقف البيع بسعر صفر — التركيبة بتروح «يُأكد على واتساب» — بس كل ما تكمل، السعر يبقى أدق.{priceSummary.states.needsAttention > 0 ? " والأسعار اللي مستنية موافقتك في الجدول اللي فوق." : ""}</p>
      {productsOk ? (
        <p className="readiness-success" role="status">
          ✓ المنتجات جاهزة: كل منتج ظاهر له سعر أو بيتباع بعرض سعر على واتساب ({productsCount(priceSummary.states.activeProducts)} ظاهر).
        </p>
      ) : (
        <button className="work-row" onClick={() => open("products")}>
          <span><strong>المنتجات</strong></span>
          <span>{priceSummary.states.activeProducts === 0 ? "مفيش منتجات ظاهرة لسه" : `${productsCount(priceSummary.missing.length)} من غير سعر`}</span>
          <small>افتح القسم وصلّح</small>
        </button>
      )}
      {group("يمنع التسعير الدقيق", blocking, "البيانات الفنية اللي التسعير الأوتوماتيك بيبني عليها.")}
      {group("يحسن التشغيل", improving, "مش بيمنع البيع، بس بيخلي التأكيد أسرع وأوضح للعميل.")}
      </div>
    </details>
  );
}
