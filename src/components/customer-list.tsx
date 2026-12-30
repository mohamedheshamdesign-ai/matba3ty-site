"use client";

// One line for each customer, and one page behind it: how to reach them,
// what they still owe, and what they ordered before.
import { useState } from "react";
import { api, egp, normalizePhone } from "@/lib/client";
import { statusName } from "@/lib/order-status";
import { AdminLink } from "./admin-link";
import type { Action, Data } from "./admin";
import { Figure } from "./money";
import { waLink } from "./lead-list";
import { EditPage, RowMenu } from "./row-menu";
import { WhatsAppIcon } from "./v2/icons";
import type { QueueTarget } from "./work-queue";

type Order = Data["orders"][number];
type Quote = Data["quotations"][number];
type Customer = { phone: string; names: string[]; orders: Order[]; quotes: Quote[]; last: string };
const day = (value: string) => new Date(value).toLocaleDateString("ar-EG-u-nu-latn", { day: "numeric", month: "long", year: "numeric" });
const sum = (rows: Order[], pick: (order: Order) => string) => rows.reduce((total, order) => total + Number(pick(order)), 0);

function customersOf(orders: Order[], quotes: Quote[]) {
  const map = new Map<string, Customer>();
  const add = (phone: string, name: string, date: string) => {
    const row = map.get(phone) ?? { phone, names: [], orders: [], quotes: [], last: date };
    if (date >= row.last) row.last = date;
    if (!row.names.includes(name)) row.names.push(name);
    map.set(phone, row);
    return row;
  };
  for (const order of orders) if (order.customer) add(order.customer.phone, order.customer.name, order.createdAt).orders.push(order);
  for (const quote of quotes) add(quote.phone, quote.name, quote.createdAt).quotes.push(quote);
  return [...map.values()].sort((a, b) => b.last.localeCompare(a.last));
}

export function CustomerList({ orders, quotes, open, repeat, openPhone, noMessages, action, busy }: {
  noMessages: string[]; action: Action; busy: boolean;
  orders: Order[]; quotes: Quote[]; openPhone?: string;
  open: (section: "orders" | "quotations", target: QueueTarget) => void;
  repeat?: (order: Order) => void;
}) {
  const [query, setQuery] = useState("");
  const [phone, setPhone] = useState(openPhone);
  const [limit, setLimit] = useState(25);
  const [owing, setOwing] = useState(false);
  const customers = customersOf(orders, quotes);
  const current = customers.find((customer) => customer.phone === phone);
  if (current) return <CustomerPage customer={current} quiet={noMessages.includes(normalizePhone(current.phone))} action={action} busy={busy} open={open} repeat={repeat} back={() => setPhone(undefined)} />;
  const restOf = (customer: Customer) => sum(customer.orders.filter((order) => !order.reviewOnly), (order) => order.money.rest);
  const debtors = customers.filter((customer) => restOf(customer) > 0);
  const visible = (owing ? [...debtors].sort((a, b) => restOf(b) - restOf(a)) : customers).filter((customer) =>
    `${customer.names.join(" ")} ${customer.phone}`.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <section className="stack" aria-label="العملاء">
      {!customers.length ? <p className="admin-empty" role="status">العملاء بيظهروا هنا لوحدهم مع أول طلب أو عرض سعر.</p> : <>
        <label className="list-search"><span className="sr-only">بحث باسم العميل أو الموبايل</span>
          <input type="search" value={query} placeholder="ابحث بالاسم أو الموبايل…" onChange={(event) => setQuery(event.target.value)} /></label>
        {debtors.length > 0 && <p className="job-actions">
          <button type="button" className="chip-button" aria-pressed={owing} onClick={() => setOwing(!owing)}>عليهم فلوس ({debtors.length})</button>
          {owing && <span>المجموع <strong><bdi>{egp(debtors.reduce((total, customer) => total + restOf(customer), 0))}</bdi></strong></span>}
        </p>}
        {visible.length ? <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>العميل</th><th>الموبايل</th><th>الطلبات</th><th>عروض الأسعار</th><th>الباقي عليه</th><th>آخر تعامل</th></tr></thead>
            <tbody>
              {visible.slice(0, limit).map((customer) => {
                const rest = restOf(customer);
                return (
                  <tr key={customer.phone}>
                    <td data-label="العميل"><button type="button" className="cell-link" onClick={() => setPhone(customer.phone)}><bdi>{customer.names.at(-1)}</bdi></button></td>
                    <td data-label="الموبايل"><bdi dir="ltr">{customer.phone}</bdi></td>
                    <td data-label="الطلبات">{customer.orders.length || "—"}</td>
                    <td data-label="عروض الأسعار">{customer.quotes.length || "—"}</td>
                    <td data-label="الباقي عليه">{rest > 0 ? <strong><bdi>{egp(rest)}</bdi></strong> : "—"}</td>
                    <td data-label="آخر تعامل">{day(customer.last)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div> : <p className="admin-empty" role="status">مفيش عميل كده. جرّب جزء من الاسم أو الرقم.</p>}
        {visible.length > limit && <button type="button" className="text-link" onClick={() => setLimit(limit + 25)}>عرض أكتر</button>}
        <small>العملاء متجمّعين برقم الموبايل.</small>
      </>}
    </section>
  );
}

function CustomerPage({ customer, open, repeat, back, quiet, action, busy }: {
  quiet: boolean; action: Action; busy: boolean;
  customer: Customer; back: () => void;
  open: (section: "orders" | "quotations", target: QueueTarget) => void; repeat?: (order: Order) => void;
}) {
  const real = customer.orders.filter((order) => !order.reviewOnly && order.status !== "cancelled");
  const chat = waLink(customer.phone);
  const address = customer.orders.at(-1)?.customer?.address;
  const orders = [...customer.orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <EditPage title={customer.names.at(-1)!} backLabel="رجوع للعملاء" onBack={back}>
      <div className="customer-top">
        <p><bdi dir="ltr">{customer.phone}</bdi>{address && <><br />{address}</>}{customer.names.length > 1 && <><br /><small>أسماء تانية بنفس الرقم: {customer.names.slice(0, -1).join("، ")}</small></>}</p>
        {chat && <a className="lead-reply" href={chat} target="_blank" rel="noreferrer"><WhatsAppIcon size={18} />كلّمه على واتساب</a>}
      </div>
      <label className="check-line"><input type="checkbox" checked={quiet} disabled={busy}
        onChange={() => void action(() => api("admin/customers", { phone: customer.phone, noMessages: !quiet }, "PATCH"), quiet ? "رجع يظهر في المتابعة." : "تمام، مش هيظهر في «محتاجين متابعة».")} />مش عايز رسايل</label>
      <div className="figures">
        <Figure label="طلبات" value={real.length} />
        <Figure label="إجمالي شغله" value={<bdi>{egp(sum(real, (order) => order.total))}</bdi>} />
        <Figure label="الباقي عليه" value={<bdi>{egp(sum(real, (order) => order.money.rest))}</bdi>} tone={sum(real, (order) => order.money.rest) > 0 ? "due" : "good"} />
      </div>
      {!!orders.length && <><h3>طلباته</h3>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>رقم الطلب</th><th>المنتج</th><th>التاريخ</th><th>الإجمالي</th><th>الباقي</th><th>الحالة</th><th>إجراءات</th></tr></thead>
            <tbody>{orders.map((order) => (
              <tr key={order.id}>
                <td data-label="رقم الطلب"><AdminLink className="cell-link" to={{ tab: "orders", record: order.number }} go={() => open("orders", { id: order.id })}><bdi dir="ltr">{order.number}</bdi></AdminLink></td>
                <td data-label="المنتج">{order.lines[0]?.productName}{order.lines.length > 1 && ` +${order.lines.length - 1}`}</td>
                <td data-label="التاريخ">{day(order.createdAt)}</td>
                <td data-label="الإجمالي"><bdi>{egp(order.total)}</bdi></td>
                <td data-label="الباقي">{Number(order.money.rest) > 0 ? <bdi>{egp(order.money.rest)}</bdi> : "—"}</td>
                <td data-label="الحالة">{statusName(order)}</td>
                <td data-label="إجراءات"><RowMenu label={`إجراءات ${order.number}`} items={[
                  { label: "فتح الطلب", onSelect: () => open("orders", { id: order.id }) },
                  ...(repeat ? [{ label: "كرّر الطلب", onSelect: () => repeat(order) }] : []),
                ]} /></td>
              </tr>
            ))}</tbody>
          </table>
        </div></>}
      {!!customer.quotes.length && <p><button type="button" className="text-link" onClick={() => open("quotations", { search: customer.phone })}>شوف عروض الأسعار بتاعته ({customer.quotes.length})</button></p>}
    </EditPage>
  );
}
