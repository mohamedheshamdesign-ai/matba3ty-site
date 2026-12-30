"use client";

// Everyone who pressed «أكد على واتساب», newest first: who, what, how much,
// one press to answer them, and where the follow-up stands. The record proves
// the press; whether the message was sent shows inside WhatsApp itself.
import { useState } from "react";
import { api, egp } from "@/lib/client";
import { plainNumber } from "@/lib/number-input";
import { WhatsAppIcon } from "./v2/icons";
import type { Action, Data } from "./admin";
import { DesignFileLinks } from "./design-file-links";
import { RowMenu } from "./row-menu";
import { AdminLink } from "./admin-link";
import { SourceSelect } from "./order-run";
import { RecordMissing } from "./record-missing";
import { ArrowRight } from "lucide-react";
import { leadAmountNote, leadFinished, leadStage, leadStageName, leadStages } from "@/lib/lead-status";
import { readOrderCode } from "@/lib/order-code";

const origins: Record<string, string> = {
  product: "صفحة منتج", cart: "السلة", quote: "عرض سعر", floating: "زرار واتساب العائم", contact: "صفحة التواصل", home: "الرئيسية",
};
const when = new Intl.DateTimeFormat("ar-EG-u-nu-latn", { timeZone: "Africa/Cairo", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });
const stages = Object.entries(leadStages);

export function waLink(phone: string) {
  const digits = phone.replace(/\D/g, "");
  const intl = digits.startsWith("20") ? digits : digits.startsWith("0") ? `2${digits}` : digits;
  return intl.length >= 11 ? `https://wa.me/${intl}` : undefined;
}

export type LeadMove = { kind: "order" | "quote"; lead: Data["whatsappLeads"][number] };
export function LeadList({ data, action, busy, make, openOrder, openQuote, code: only, showCode }: {
  /** One request, named by the address with the code of its message. */
  code?: string; showCode: (code?: string) => void;
  data: Data; action: Action; busy: boolean;
  /** Opens the order or quote form filled with what this press says. */
  make?: (move: LeadMove) => void;
  openOrder: (number: string) => void; openQuote: (number: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [stage, setStage] = useState("");
  const [limit, setLimit] = useState(25);
  const leads = data.whatsappLeads ?? [];
  if (!leads.length)
    return <p className="admin-empty" role="status">لسه محدش داس «أكد على واتساب». أول عميل يعملها هيظهر هنا باللي اختاره وسعره.</p>;
  const needle = query.trim().toLowerCase();
  const phone = plainNumber(needle).replace(/\s/g, "");
  const code = readOrderCode(needle);
  const found = leads.filter((lead) => only ? lead.code === only :
    !needle || (!!code && lead.code === code) || [lead.productName, lead.customerName, lead.choices, lead.orderRef, lead.orderNumber, lead.quoteNumber].join(" ").toLowerCase().includes(needle) ||
    (!!phone && !!lead.customerPhone?.replace(/\s/g, "").includes(phone)));
  const matches = found.filter((lead) => !stage || leadStage(lead.status) === stage);
  if (only && !found.length) return <RecordMissing what={`الطلب بالكود ${only}`} back={() => showCode()} />;
  const setStatus = (id: string, status: string) =>
    void action(() => api("admin/whatsapp-leads", { id, status }, "PATCH"), "اتغيّرت الحالة.");
  return (
    <section className="stack" aria-label="طلبات واتساب">
      <p className="muted">كل واحد داس «أكد على واتساب» بيتسجل هنا. ده لسه استفسار، مش طلب مؤكد ولا بيع.</p>
      {only ? <button type="button" className="text-link admin-back" onClick={() => showCode()}><ArrowRight size={16} aria-hidden />كل طلبات واتساب</button> : <div className="list-filters">
        <label className="list-search"><span className="sr-only">بحث في طلبات واتساب</span>
          <input type="search" value={query} placeholder="ابحث بكود الطلب أو اسم العميل أو رقمه أو المنتج…"
            onChange={(event) => { setQuery(event.target.value); setLimit(25); }} /></label>
        <div className="queue-links" role="group" aria-label="الحالة">
          {[["", "الكل"], ...stages, ["done", leadStageName("done")]].map(([key, name]) => {
            const count = key ? found.filter((lead) => leadStage(lead.status) === key).length : found.length;
            return (!key || count > 0 || stage === key) && (
              <button type="button" key={key} aria-pressed={stage === key} onClick={() => { setStage(key); setLimit(25); }}>{name} <strong>{count}</strong></button>
            );
          })}
        </div>
      </div>}
      {matches.length ? (
        <div className="admin-table-wrap">
          <table className="admin-table lead-table">
            <thead><tr><th>الطلب</th><th>العميل</th><th>السعر</th><th>الحالة</th><th>الرد</th><th><span className="sr-only">إجراءات</span></th></tr></thead>
            <tbody>
              {matches.slice(0, limit).map((lead) => {
                const name = lead.productName || "استفسار عام";
                const link = lead.customerPhone ? waLink(lead.customerPhone) : undefined;
                return (
                  <tr key={lead.id} data-status={leadStage(lead.status)}>
                    <td data-label="الطلب">
                      <strong>{lead.lines ? `${lead.lines.length} منتجات` : name}{lead.quantity ? <> × <bdi>{lead.quantity}</bdi></> : null}</strong>
                      <small className="lead-when">{lead.code && <><AdminLink to={{ tab: "leads", record: lead.code }} go={() => showCode(lead.code)} className="lead-code" dir="ltr">{lead.code}</AdminLink> · </>}{when.format(new Date(lead.createdAt))}</small>
                      {lead.sameCode && <small className="lead-when">الكود ده مع طلب تاني، اتأكد من المواصفات.</small>}
                      {lead.lines && <ul className="lead-lines">{lead.lines.map((line, index) => <li key={index}>{line.name}{line.quantity && <> × <bdi>{line.quantity}</bdi></>}</li>)}</ul>}
                      <DesignFileLinks files={lead.files} missing={lead.filesMissing} names={lead.lines?.map((line) => line.name)} />
                      <details open={!!only || undefined}>
                        <summary>التفاصيل</summary>
                        <dl>
                          {lead.choices && <><dt>اختار</dt><dd>{lead.choices}</dd></>}
                          {lead.notes && <><dt>ملاحظات</dt><dd>{lead.notes}</dd></>}
                          {lead.destination && <><dt>العنوان</dt><dd>{lead.destination}</dd></>}
                          {lead.customerEmail && <><dt>البريد</dt><dd dir="ltr">{lead.customerEmail}</dd></>}
                          {lead.orderRef && <><dt>رقم الطلب</dt><dd dir="ltr">{lead.orderRef}</dd></>}
                          <dt>داس من</dt><dd>{origins[lead.origin] ?? lead.origin}{lead.page && <> <bdi dir="ltr">{lead.page}</bdi></>}</dd>
                          <dt>عرفنا منين</dt><dd><SourceSelect value={lead.cameFrom} label={`عرفنا منين: طلب ${name}`} disabled={busy} onPick={(cameFrom) => void action(() => api("admin/whatsapp-leads", { id: lead.id, cameFrom }, "PATCH"), "اتكتب المصدر.")} /></dd>
                          {(lead.source || lead.referrer) && <><dt>جه من</dt><dd dir="ltr">{[lead.source, lead.referrer].filter(Boolean).join(" · ")}</dd></>}
                        </dl>
                      </details>
                    </td>
                    <td data-label="العميل"><span>{lead.customerName || "هيبان في واتساب"}{lead.customerPhone && <small className="lead-when" dir="ltr">{lead.customerPhone}</small>}</span></td>
                    <td data-label="السعر">{lead.shownPrice ? <span><bdi>{egp(lead.shownPrice)}</bdi>{lead.preliminaryPrice && <small> مبدئي</small>}{(lead.shipping || lead.coupon) && <small className="lead-when">{leadAmountNote(lead)}</small>}</span> : "على واتساب"}</td>
                    <td data-label="الحالة">
                      <select className="cell-select lead-stage" data-status={leadStage(lead.status)} aria-label={`حالة طلب ${name}`} value={leadStage(lead.status)} disabled={busy}
                        onChange={(event) => setStatus(lead.id, event.target.value)}>
                        {lead.status === "done" && <option value="done">{leadStageName("done")}</option>}
                        {stages.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                      </select>
                    </td>
                    <td data-label="الرد" data-empty={(!link && !lead.orderNumber && !lead.quoteNumber && (!make || leadFinished(lead.status))) || undefined}>{link
                      ? <a className="lead-reply" href={link} target="_blank" rel="noreferrer"><WhatsAppIcon size={17} />رد عليه</a>
                      : <small>من واتساب</small>}{" "}
                      {lead.orderNumber ? <button type="button" className="text-link" onClick={() => openOrder(lead.orderNumber!)}>افتح الطلب</button>
                        : lead.quoteNumber ? <button type="button" className="text-link" onClick={() => openQuote(lead.quoteNumber!)}>افتح العرض</button>
                        : make && !leadFinished(lead.status) && <button type="button" className="chip-button" onClick={() => make({ kind: "order", lead })}>سجّله طلب</button>}</td>
                    <td data-label="إجراءات"><RowMenu label={`إجراءات طلب ${name}`} items={[
                      ...(make && !lead.orderNumber ? [{ label: "سجّله طلب", onSelect: () => make({ kind: "order" as const, lead }) }] : []),
                      ...(make && !lead.orderNumber && !lead.quoteNumber ? [{ label: "اعمله عرض سعر", onSelect: () => make({ kind: "quote" as const, lead }) }] : []),
                      ...(lead.customerPhone ? [{ label: "نسخ الرقم", onSelect: () => void navigator.clipboard?.writeText(lead.customerPhone ?? "") }] : []),
                      ...(lead.destination ? [{ label: "نسخ العنوان", onSelect: () => void navigator.clipboard?.writeText(lead.destination ?? "") }] : []),
                      ...stages.filter(([key]) => key !== leadStage(lead.status) && key !== "new" && key !== "converted")
                        .map(([key, label]) => ({ label: `خليها «${label}»`, disabled: busy, onSelect: () => setStatus(lead.id, key) })),
                    ]} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : <p className="admin-empty" role="status">مفيش طلبات كده. غيّر البحث أو الحالة.</p>}
      {matches.length > limit && <button type="button" className="button secondary" onClick={() => setLimit(limit + 25)}>اعرض أكتر</button>}
      {leads.length >= 200 && <small>بنعرض آخر 200 واحد.</small>}
    </section>
  );
}
