"use client";

// Money, written down in as few taps as possible: what came in on an order,
// what the shop spent, and what is left of the month. Nothing here takes a
// payment from anyone.
import { useState, type ReactNode } from "react";
import { CircleCheck, FileSpreadsheet } from "lucide-react";
import { api, egp, egpOff, ordersCount } from "@/lib/client";
import {
  expenseCategories, live, monthOf, paymentMethods, shopDay,
  type BookEntry, type ExpenseCategory, type Payment, type PaymentMethod,
} from "@/lib/books";
import { plainNumber } from "@/lib/number-input";
import { whatsappUrl } from "@/lib/whatsapp-order";
import type { Action, Data } from "./admin";
import { waLink } from "./lead-list";
import { RowMenu } from "./row-menu";
import { ask } from "./confirm-dialog";
import { WhatsAppIcon } from "./v2/icons";

type Order = Data["orders"][number];
const dayName = new Intl.DateTimeFormat("ar-EG-u-nu-latn", { day: "numeric", month: "long", timeZone: "UTC" });
const monthName = new Intl.DateTimeFormat("ar-EG-u-nu-latn", { month: "long", year: "numeric", timeZone: "UTC" });
export const showDay = (day: string) => dayName.format(new Date(`${day}T12:00:00Z`));
const showMonth = (month: string) => monthName.format(new Date(`${month}-15T12:00:00Z`));

/** Sends one change. The id stays the same until the server says it is
 * saved, so pressing again after a cut connection never counts twice. */
export function useBookEntry(action: Action) {
  const [id, setId] = useState(() => crypto.randomUUID());
  return {
    id,
    save: (entry: BookEntry, message: string, after?: () => void) => action(async () => {
      await api("admin/books", entry);
      setId(crypto.randomUUID());
      after?.();
    }, message),
  };
}

export function MoneyInput({ value, onChange, ...rest }: { value: string; onChange: (value: string) => void } &
  Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type">) {
  return <input dir="ltr" inputMode="decimal" autoComplete="off" {...rest} value={value}
    onChange={(event) => {
      const text = plainNumber(event.target.value);
      if (/^\d{0,8}\.?\d{0,3}$/.test(text)) onChange(text);
    }} />;
}

export function Picks<T extends string>({ legend, options, value, onChange, name }: {
  legend: string; name: string; options: Record<T, string>; value: T | ""; onChange: (value: T) => void;
}) {
  return (
    <fieldset className="calc-chips">
      <legend>{legend}</legend>
      {(Object.entries(options) as [T, string][]).map(([key, label]) => (
        <label key={key}><input type="radio" name={name} checked={value === key} onChange={() => onChange(key)} />{label}</label>
      ))}
    </fieldset>
  );
}

function DayAndNote({ day, setDay, note, setNote, hint }: {
  day: string; setDay: (value: string) => void; note: string; setNote: (value: string) => void; hint: string;
}) {
  return (
    <details className="entry-more">
      <summary>تاريخ تاني أو ملاحظة</summary>
      <div className="editor-grid">
        <label className="field">التاريخ<input type="date" value={day} max={shopDay()} onChange={(event) => setDay(event.target.value || shopDay())} /></label>
        <label className="field">ملاحظة<input value={note} maxLength={200} placeholder={hint} onChange={(event) => setNote(event.target.value)} /></label>
      </div>
    </details>
  );
}

export function Figure({ label, value, tone, children }: { label: string; value: ReactNode; tone?: "good" | "due"; children?: ReactNode }) {
  return <div className="figure" data-tone={tone}><small>{label}</small><strong>{value}</strong>{children}</div>;
}

/* ---------- One order ---------- */
export function OrderMoney({ order, action, busy, canRecord }: {
  order: Order; action: Action; busy: boolean; canRecord: boolean;
}) {
  const { paid, rest, owed, state } = order.money;
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [day, setDay] = useState(shopDay);
  const [note, setNote] = useState("");
  const [refund, setRefund] = useState(false);
  const [writing, setWriting] = useState(false);
  const [saved, setSaved] = useState<{ amount: string; refund: boolean }>();
  const entry = useBookEntry(action);
  const returning = refund || state === "owed";
  // The agreed deposit is one press until the first money arrives.
  const deposit = Number(paid) === 0 && order.deposit && Number(order.deposit) < Number(rest) ? order.deposit : "";
  const possible = canRecord && !order.reviewOnly && (returning ? Number(paid) > 0 : Number(rest) > 0);
  const open = possible && (writing || returning);
  const rows = live(order.payments).filter((row) => Number(row.amount) > 0);
  const chat = order.customer && waLink(order.customer.phone);
  const receipt = chat && saved && whatsappUrl(chat.split("/").at(-1)!, [
    saved.refund ? `رجّعنالك ${egp(saved.amount)} على طلب ${order.number}.` : `وصلنا منك ${egp(saved.amount)} على طلب ${order.number}.`,
    `إجمالي الطلب ${egp(order.total)}، والمدفوع ${egp(paid)}.`,
    ...(state === "cancelled" || state === "owed" ? [] : [Number(rest) > 0 ? `الباقي ${egp(rest)}.` : "الطلب مدفوع بالكامل."]),
    "شكرًا، مطبعتي",
  ].join("\n"));
  return (
    <section className="money-box" aria-label="فلوس الطلب">
      <div className="figures">
        <Figure label="إجمالي الطلب" value={<bdi>{egp(order.total)}</bdi>} />
        <Figure label="وصل من العميل" value={<bdi>{egp(paid)}</bdi>} tone={state === "full" ? "good" : undefined} />
        {state === "owed" || state === "cancelled"
          ? <Figure label="يترجّع للعميل" value={<bdi>{egp(owed)}</bdi>} tone={state === "owed" ? "due" : undefined} />
          : <Figure label="الباقي عليه" value={<bdi>{egp(rest)}</bdi>} tone={Number(rest) > 0 ? "due" : "good"} />}
      </div>
      {saved && (
        <div className="entry-saved" role="status">
          <CircleCheck size={19} aria-hidden="true" />
          <span>{saved.refund ? "اتسجّل المرتجع" : "اتسجّل المبلغ"} <bdi>{egp(saved.amount)}</bdi></span>
          {receipt && <a className="lead-reply" href={receipt} target="_blank" rel="noreferrer"><WhatsAppIcon size={17} />جهّز رسالة للعميل</a>}
        </div>
      )}
      {possible && !open && <button type="button" className="button money-open" onClick={() => { setSaved(undefined); setWriting(true); if (deposit) { setAmount(deposit); setNote("عربون"); } }}>
        {deposit ? <>سجّل العربون <bdi>{egp(deposit)}</bdi></> : "سجّل مبلغ وصلك"}</button>}
      {open && (
        <form className="stack" aria-label={returning ? "تسجيل مرتجع" : "تسجيل مبلغ"} onSubmit={(event) => {
          event.preventDefault();
          void entry.save({
            action: "payment.add", id: entry.id, orderId: order.id, kind: returning ? "refund" : "in", amount, method, day, note,
          }, returning ? "اتسجّل المرتجع." : "اتسجّل المبلغ.", () => {
            setSaved({ amount, refund: returning });
            setAmount(""); setNote(""); setDay(shopDay()); setRefund(false); setWriting(false);
          });
        }}>
          <h3>{returning ? "رجّعت كام للعميل؟" : "وصلك كام؟"}</h3>
          <div className="entry-amount">
            <label><span className="sr-only">المبلغ بالجنيه</span>
              <MoneyInput required autoFocus placeholder="المبلغ بالجنيه" value={amount} onChange={setAmount} /></label>
            {!returning && Number(paid) === 0 && <button type="button" className="chip-button" onClick={() => setAmount(String(Math.ceil(Number(order.total) / 2)))}>نص المبلغ</button>}
            <button type="button" className="chip-button" onClick={() => setAmount(returning ? paid : rest)}>{returning ? "كل اللي دفعه" : Number(paid) ? "الباقي كله" : "المبلغ كله"}</button>
          </div>
          <Picks legend={returning ? "رجّعته إزاي؟" : "وصلك إزاي؟"} name={`method-${order.id}`} options={paymentMethods} value={method} onChange={setMethod} />
          <DayAndNote day={day} setDay={setDay} note={note} setNote={setNote} hint="مثلًا: عربون" />
          <div className="job-actions">
            <button className="button" disabled={busy || !(Number(amount) > 0)}>{returning ? "سجّل المرتجع" : "سجّل المبلغ"}</button>
            {!(Number(amount) > 0) && <small>اكتب المبلغ الأول.</small>}
            {state !== "owed" && <button type="button" className="text-link" onClick={() => { setRefund(false); setWriting(false); setAmount(""); }}>إلغاء</button>}
          </div>
        </form>
      )}
      {!!rows.length && <PaymentRows rows={rows} order={order} action={action} busy={busy} canRecord={canRecord} />}
      {canRecord && !open && state !== "owed" && Number(paid) > 0 && !order.reviewOnly &&
        <button type="button" className="text-link" onClick={() => { setSaved(undefined); setRefund(true); setAmount(""); }}>رجّعت مبلغ للعميل؟ سجّله</button>}
    </section>
  );
}
function PaymentRows({ rows, order, action, busy, canRecord }: {
  rows: Payment[]; order: Order; action: Action; busy: boolean; canRecord: boolean;
}) {
  return (
    <ul className="money-rows" aria-label="الدفعات">
      {rows.map((row) => (
        <li key={row.id}>
          <strong data-kind={row.kind}><bdi>{row.kind === "refund" ? egpOff(row.amount) : egp(row.amount)}</bdi></strong>
          <span>{row.kind === "refund" ? "مرتجع، " : ""}{paymentMethods[row.method]}{row.note && ` · ${row.note}`}</span>
          <small>{showDay(row.day)} · {row.by}</small>
          {canRecord && !row.verified && <RowMenu label={`إجراءات دفعة ${egp(row.amount)}`} items={[{
            label: "اتسجلت غلط؟ الغيها", danger: true, disabled: busy, onSelect: async () => {
              if (await ask({ title: `تلغي ${egp(row.amount)} من الطلب ${order.number}؟`, effect: "المدفوع والباقي هيتحسبوا من غيرها، وهتفضل ظاهرة في سجل النشاط.", yes: "الغي الدفعة", danger: true }))
                void action(() => api("admin/books", { action: "payment.void", id: row.id, orderId: order.id }), "اتلغت الدفعة.");
            },
          }]} />}
        </li>
      ))}
    </ul>
  );
}

/* ---------- The month ---------- */
export function MoneyMonth({ data, action, busy, openOrder }: {
  data: Data; action: Action; busy: boolean; openOrder: (id: string) => void;
}) {
  const books = data.books!;
  const now = monthOf(shopDay());
  const [month, setMonth] = useState(now);
  const choices = [...new Set([now, ...books.months.map((item) => item.month)])].sort().reverse();
  const current = books.months.find((item) => item.month === month);
  const expenses = live(books.expenses).filter((item) => monthOf(item.day) === month)
    .sort((a, b) => b.day.localeCompare(a.day) || b.at.localeCompare(a.at));
  const received = Number(current?.received ?? 0) - Number(current?.returned ?? 0);
  const most = Math.max(1, ...(current?.byCategory ?? []).map((item) => Number(item.amount)));
  return (
    <div className="stack">
      <div className="list-head">
        <label className="month-pick"><span className="sr-only">الشهر</span>
          <select value={month} onChange={(event) => setMonth(event.target.value)}>
            {choices.map((item) => <option key={item} value={item}>{item === now ? `الشهر ده، ${showMonth(item)}` : showMonth(item)}</option>)}
          </select>
        </label>
        <a className="button secondary" href={`/api/v1/admin/books/export?month=${month}`} download><FileSpreadsheet size={18} aria-hidden="true" />نزّل الشهر إكسل</a>
        <a className="text-link" href="/api/v1/admin/books/export" download>كل الشهور</a>
      </div>
      <div className="figures figures-wide">
        <Figure label="وصل من العملاء" value={<bdi>{egp(received)}</bdi>} />
        <Figure label="اتصرف" value={<bdi>{egp(current?.spent ?? 0)}</bdi>} />
        <Figure label={Number(current?.left ?? 0) < 0 ? "اتصرف أكتر من اللي وصل بـ" : "الباقي من حركة الشهر"} value={<bdi>{egp(Math.abs(Number(current?.left ?? 0)))}</bdi>} tone={Number(current?.left ?? 0) < 0 ? "due" : "good"} />
      </div>
      <div className="money-columns">
        <ExpenseForm action={action} busy={busy} />
        <section className="panel stack" aria-label="مصاريف الشهر">
          <h2>مصاريف {showMonth(month)}</h2>
          {!!current?.byCategory.length && (
            <ul className="spend-bars">
              {current.byCategory.map((item) => (
                <li key={item.category}>
                  <span>{expenseCategories[item.category]}</span><bdi>{egp(item.amount)}</bdi>
                  <i aria-hidden="true"><b style={{ width: `${Math.max(3, Number(item.amount) / most * 100)}%` }} /></i>
                </li>
              ))}
            </ul>
          )}
          {!expenses.length ? <p className="admin-empty" role="status">لسه مفيش مصاريف متسجلة في الشهر ده.</p> : (
            <ul className="money-rows" aria-label="المصاريف">
              {expenses.map((item) => (
                <li key={item.id}>
                  <strong><bdi>{egp(item.amount)}</bdi></strong>
                  <span>{expenseCategories[item.category]}{item.note && ` · ${item.note}`}</span>
                  <small>{showDay(item.day)} · {item.by}</small>
                  {!item.materialId && <RowMenu label={`إجراءات مصروف ${egp(item.amount)}`} items={[{
                    label: "اتسجل غلط؟ الغيه", danger: true, disabled: busy, onSelect: async () => {
                      if (await ask({ title: `تلغي مصروف ${egp(item.amount)} من ${expenseCategories[item.category]}؟`, yes: "الغي المصروف", danger: true }))
                        void action(() => api("admin/books", { action: "expense.void", id: item.id }), "اتلغى المصروف.");
                    },
                  }]} />}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <Outstanding data={data} openOrder={openOrder} />
      <section className="panel stack" aria-label="مكسب الطلبات المتسلمة">
        <h2>مكسب الطلبات اللي اتسلّمت</h2>
        {!current?.delivered ? <p className="muted">مفيش طلبات اتسلّمت في الشهر ده.</p> : current.profit === null ? (
          <>
            <p><strong>التكلفة ناقصة</strong>، فمش هنقول رقم مش مظبوط. المبيعات <bdi>{egp(current.sales)}</bdi> من {ordersCount(current.delivered)}، ومنهم {current.missing.length} من غير تكلفة:</p>
            <p className="job-actions">{current.missing.slice(0, 8).map((number) => {
              const order = data.orders.find((item) => item.number === number);
              return order ? <button key={number} type="button" className="chip-button" onClick={() => openOrder(order.id)}><bdi dir="ltr">{number}</bdi></button>
                : <bdi key={number} dir="ltr">{number}</bdi>;
            })}</p>
            <small>اكتب تكلفة كل سعر في صفحة المنتج، والطلبات الجديدة هتتحسب لوحدها.</small>
          </>
        ) : <p>بعت بـ <bdi>{egp(current.sales)}</bdi> وكسبت حوالي <strong><bdi>{egp(current.profit)}</bdi></strong> بعد تكلفة الطباعة.</p>}
        <details className="entry-more">
          <summary>ليه الرقم ده لوحده؟</summary>
          <p>«حركة الشهر» فلوس دخلت وخرجت فعلًا. و«المكسب» تقدير من تكلفة كل طلب، والتكلفة دي فيها الورق والتشغيل. لو طرحنا المصاريف منه كمان، الورق والإيجار هيتحسبوا مرتين. الشحن مش محسوب في المبيعات.</p>
        </details>
      </section>
    </div>
  );
}
function ExpenseForm({ action, busy }: { action: Action; busy: boolean }) {
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState<ExpenseCategory | "">("");
  const [day, setDay] = useState(shopDay);
  const [note, setNote] = useState("");
  const entry = useBookEntry(action);
  return (
    <form className="panel stack" aria-label="تسجيل مصروف" onSubmit={(event) => {
      event.preventDefault();
      if (!category) return;
      void entry.save({ action: "expense.add", id: entry.id, category, amount, day, note }, "اتسجّل المصروف.",
        () => { setAmount(""); setCategory(""); setNote(""); setDay(shopDay()); });
    }}>
      <h2>صرفت كام؟</h2>
      <label className="entry-amount"><span className="sr-only">المبلغ بالجنيه</span>
        <MoneyInput required placeholder="المبلغ بالجنيه" value={amount} onChange={setAmount} /></label>
      <Picks legend="على إيه؟" name="expense-category" options={expenseCategories} value={category} onChange={setCategory} />
      <DayAndNote day={day} setDay={setDay} note={note} setNote={setNote} hint="مثلًا: فاتورة نوفمبر" />
      <button className="button" disabled={busy || !(Number(amount) > 0) || !category}>سجّل المصروف</button>
      {(!(Number(amount) > 0) || !category) && <small>{Number(amount) > 0 ? "اختار المصروف على إيه." : "اكتب المبلغ الأول."}</small>}
    </form>
  );
}
function Outstanding({ data, openOrder }: { data: Data; openOrder: (id: string) => void }) {
  const [limit, setLimit] = useState(6);
  const real = data.orders.filter((order) => !order.reviewOnly);
  const owed = real.filter((order) => order.money.state === "owed");
  const due = real.filter((order) => Number(order.money.rest) > 0);
  const rows = [...owed, ...due.reverse()];
  const total = due.reduce((sum, order) => sum + Number(order.money.rest), 0);
  if (!rows.length) return null;
  return (
    <section className="panel stack" aria-label="فلوس عند العملاء">
      <h2>لسه عند العملاء <bdi>{egp(total)}</bdi></h2>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead><tr><th>الطلب</th><th>العميل</th><th>الإجمالي</th><th>وصل</th><th>الباقي</th></tr></thead>
          <tbody>{rows.slice(0, limit).map((order) => (
            <tr key={order.id}>
              <td data-label="الطلب"><button type="button" className="cell-link" onClick={() => openOrder(order.id)}><bdi dir="ltr">{order.number}</bdi></button></td>
              <td data-label="العميل">{order.customer?.name ?? "—"}</td>
              <td data-label="الإجمالي"><bdi>{egp(order.total)}</bdi></td>
              <td data-label="وصل"><bdi>{egp(order.money.paid)}</bdi></td>
              <td data-label="الباقي">{order.money.state === "owed"
                ? <span className="job-status" data-tone="red">يترجّع <bdi>{egp(order.money.owed)}</bdi></span>
                : <><strong><bdi>{egp(order.money.rest)}</bdi></strong>{Number(order.deposit) > 0 && Number(order.money.paid) < Number(order.deposit) && <><br /><small>منهم عربون <bdi>{egp(order.deposit!)}</bdi> لسه ما وصلش كله</small></>}</>}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      {rows.length > limit && <button type="button" className="text-link" onClick={() => setLimit(limit + 12)}>عرض أكتر</button>}
    </section>
  );
}
