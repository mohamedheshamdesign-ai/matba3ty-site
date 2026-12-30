"use client";

// Small facts on an order that make the shop's numbers true, and the list of
// customers worth a message after delivery. Staff send every message
// themselves: nothing here sends anything.
import { useState } from "react";
import { shopDay } from "@/lib/books";
import { api } from "@/lib/client";
import { customerSources, troubleKinds, troubleReasons, type CustomerSource, type TroubleKind } from "@/lib/customer-source";
import { whatsappUrl } from "@/lib/whatsapp-order";
import { AdminLink } from "./admin-link";
import type { Action, Data } from "./admin";
import { waLink } from "./lead-list";
import { showDay } from "./money";
import { RowMenu } from "./row-menu";
import { WhatsAppIcon } from "./v2/icons";
import type { QueueTarget } from "./work-queue";

const names = <T extends object>(value: T) => Object.entries(value) as [keyof T & string, string][];

export function SourceSelect({ value, onPick, disabled, label = "عرفنا منين" }: {
  value?: CustomerSource | ""; onPick: (value: CustomerSource) => void; disabled?: boolean; label?: string;
}) {
  return (
    <select className="cell-select" aria-label={label} value={value ?? ""} disabled={disabled} onChange={(event) => { if (event.target.value) onPick(event.target.value as CustomerSource); }}>
      {!value && <option value="">مش مكتوب</option>}
      {names(customerSources).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
    </select>
  );
}

export function OrderFacts({ order, action, busy }: { order: Data["orders"][number]; action: Action; busy: boolean }) {
  // The kind waits here until its reason is picked, so half an answer is
  // never saved.
  const [kind, setKind] = useState<TroubleKind | "">(order.trouble?.kind ?? "");
  const change = (body: object, message: string) => void action(() => api("admin/orders", { id: order.id, ...body }, "PATCH"), message);
  return (
    <div className="order-agreement order-facts">
      <dl>
        <dt>عرفنا منين</dt>
        <dd><SourceSelect value={order.cameFrom} disabled={busy} onPick={(cameFrom) => change({ cameFrom }, "اتكتب مصدر الطلب.")} /></dd>
        <dt>حصلت مشكلة؟</dt>
        <dd className="order-trouble">
          <select className="cell-select" aria-label="حصلت مشكلة؟" value={kind} disabled={busy} onChange={(event) => {
            const next = event.target.value as TroubleKind | "";
            setKind(next);
            if (!next && order.trouble) change({ trouble: "none" }, "اتشالت المشكلة.");
            if (next && order.trouble) change({ trouble: { kind: next, reason: order.trouble.reason } }, "اتغيّرت المشكلة.");
          }}>
            <option value="">لأ، كله تمام</option>
            {names(troubleKinds).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
          </select>
          {kind && <select className="cell-select" aria-label="السبب" value={order.trouble?.reason ?? ""} disabled={busy}
            onChange={(event) => { if (event.target.value) change({ trouble: { kind, reason: event.target.value } }, "اتكتب السبب."); }}>
            {!order.trouble && <option value="">اختار السبب</option>}
            {names(troubleReasons).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
          </select>}
        </dd>
      </dl>
      {order.late && !order.trouble && <p>الطلب عدّى ميعاده. اختار «{troubleKinds.late}» واكتب السبب عشان نعرف إيه اللي بيأخّرنا.</p>}
    </div>
  );
}

export function NeedFollowUp({ rows, action, busy, open }: {
  rows: Data["followUps"] | undefined; action: Action; busy: boolean; open: (section: "orders", target: QueueTarget) => void;
}) {
  const [all, setAll] = useState(false);
  // A list that did not arrive hides this block, never the whole dashboard.
  if (!rows?.length) return null;
  const done = (row: (typeof rows)[number]) => void action(() => api("admin/orders", { id: row.id, followed: row.kind }, "PATCH"), "تمام، اتشال من القايمة.");
  return (
    <section className="work-sheet follow-up" aria-label="محتاجين متابعة">
      <div className="row between">
        <h2>محتاجين متابعة</h2>
        <small className="muted">الزرار بيفتح واتساب والرسالة مكتوبة، وإنت اللي بتبعتها.</small>
      </div>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead><tr><th>العميل</th><th>الطلب</th><th>اتسلّم</th><th>الرسالة</th><th>خلصت؟</th><th><span className="sr-only">إجراءات</span></th></tr></thead>
          <tbody>
            {rows.slice(0, all ? undefined : 5).map((row) => {
              const chat = waLink(row.phone);
              return (
                <tr key={row.id}>
                  <td data-label="العميل"><bdi>{row.name}</bdi></td>
                  <td data-label="الطلب"><AdminLink className="cell-link" to={{ tab: "orders", record: row.number }} go={() => open("orders", { id: row.id })}>{row.product}{row.more > 0 && ` +${row.more}`}</AdminLink></td>
                  <td data-label="اتسلّم">{showDay(shopDay(row.delivered))}</td>
                  <td data-label="الرسالة">{chat
                    ? <a className="lead-reply" href={whatsappUrl(chat.split("/").at(-1)!, row.message)} target="_blank" rel="noreferrer" aria-label={`${row.kind === "first" ? "اسأل" : "فكّر"} ${row.name} على واتساب`}><WhatsAppIcon size={17} />{row.kind === "first" ? "وصلك تمام؟" : "تطبع تاني؟"}</a>
                    : <small>الرقم ناقص</small>}</td>
                  <td data-label="خلصت؟"><button type="button" className="chip-button" disabled={busy} aria-label={`خلصت متابعة ${row.name}`} onClick={() => done(row)}>خلصت</button></td>
                  <td data-label="إجراءات"><RowMenu label={`إجراءات ${row.name}`} items={[
                    { label: "افتح الطلب", onSelect: () => open("orders", { id: row.id }) },
                    { label: "مش عايز رسايل", disabled: busy, onSelect: () => void action(() => api("admin/customers", { phone: row.phone, noMessages: true }, "PATCH"), "تمام، مش هيظهر هنا تاني.") },
                  ]} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {rows.length > 5 && !all && <button type="button" className="text-link" onClick={() => setAll(true)}>اعرض الباقي ({rows.length - 5})</button>}
    </section>
  );
}
