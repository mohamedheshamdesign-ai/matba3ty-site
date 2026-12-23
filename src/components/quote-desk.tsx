"use client";
import { isStaging } from "@/lib/staging";
import { StagingMessage } from "./staging-message";
import { useState } from "react";
import type { staffView } from "@/lib/quotations";
import { api, egp } from "@/lib/client";
import { QuoteSummary, quoteLabels, quoteMessage } from "./quote-summary";
import type { OfferDraft } from "@/lib/job-management";
type Attempts = Record<string, {total:string;message:string}>;

function piastres(value: string) {
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(value)) return;
  const [whole, fraction = ""] = value.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

function OfferForm({
  quote,
  busy,
  publish,
  savedDraft,
}: {
  quote: ReturnType<typeof staffView>;
  busy: boolean;
  publish: (total: string, message: string, draftVersion: number, terms:string, amounts?:string[]) => Promise<void>;
  savedDraft:(draft:OfferDraft)=>void;
}) {
  const [total, setTotal] = useState(quote.draft?.total || "");
  const [terms, setTerms] = useState(quote.draft?.terms || "");
  const [explain, setExplain] = useState(quote.draft?.explain || false);
  const [version, setVersion] = useState(quote.draft?.version || 0);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [amounts, setAmounts] = useState<string[]>(() =>
    quote.draft?.amounts ?? Array(quote.items.length + 1).fill(""),
  );
  const parts = amounts.map(piastres);
  const complete = parts.every((value) => value !== undefined);
  const sum = complete ? parts.reduce((a, b) => a + b, 0) : undefined;
  const delivered = piastres(total);
  const difference =
    sum !== undefined && delivered !== undefined ? sum - delivered : undefined;
  const breakdown =
    explain && complete
      ? parts
          .map((value, index) => {
            const item = quote.items[index];
            const label = item
              ? `البند ${index + 1} (الكمية ${item.quantity})`
              : "التسليم";
            return `${label} — ${egp(value / 100)}`;
          })
          .join("\n")
      : "";
  const message = [terms.trim(), breakdown].filter(Boolean).join("\n\n");
  const invalid = message.length > 1000 || (explain && difference !== 0);
  return (
    <fieldset className="quote-edit stack" disabled={saving}>
    <form
      className="stack"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!busy && !invalid && terms.trim().length >= 3)
          await publish(total, message, version, terms.trim(),explain?amounts:undefined);
      }}
    >
      <label>
        الإجمالي النهائي شامل التسليم بالجنيه
        <input
          name="total"
          type="number"
          min="0.01"
          max="99999999.99"
          step="0.01"
          required
          value={total}
          onChange={(e) => setTotal(e.target.value)}
          disabled={busy}
        />
      </label>
      {quote.items.length > 0 && (
        <label className="row">
          <input
            type="checkbox"
            checked={explain}
            onChange={(e) => setExplain(e.target.checked)}
            disabled={busy}
          />
          أضف تفصيل السعر للعميل
        </label>
      )}
      {explain && (
        <fieldset className="stack" disabled={busy}>
          <legend>سعر البيع لكل بند بالجنيه</legend>
          <small>
            العميل هيشوف المبالغ والشروط. ما تكتبش تكاليف المطبعة الداخلية.
          </small>
          {amounts.map((value, index) => {
            const item = quote.items[index];
            return (
              <label key={index}>
                {item
                  ? `${index + 1}. ${item.title} × ${item.quantity}`
                  : "تكلفة التسليم"}
                <input
                  type="number"
                  name="amount"
                  inputMode="decimal"
                  required
                  min="0"
                  max="99999999.99"
                  step="0.01"
                  value={value}
                  onChange={(e) =>
                    setAmounts(
                      amounts.map((amount, n) =>
                        n === index ? e.target.value : amount,
                      ),
                    )
                  }
                />
              </label>
            );
          })}
          <div role="status" aria-atomic="true">
            {sum === undefined ? (
              "اكتب المبالغ شاملة تكلفة التسليم."
            ) : (
              <strong>
                مجموع البنود والتسليم <bdi>{egp(sum / 100)}</bdi>
              </strong>
            )}
            {difference !== undefined &&
              (difference === 0 ? (
                <p>المجموع مطابق للإجمالي النهائي.</p>
              ) : (
                <p className="error">
                  المجموع {difference > 0 ? "أعلى" : "أقل"} من الإجمالي النهائي
                  بمبلغ <bdi>{egp(Math.abs(difference) / 100)}</bdi>.
                </p>
              ))}
          </div>
        </fieldset>
      )}
      <label>
        المواصفات المتفق عليها وتفاصيل الشحن وشروط العرض
        <textarea
          name="message"
          required
          minLength={3}
          maxLength={1000}
          value={terms}
          onChange={(e) => setTerms(e.target.value)}
          disabled={busy}
        />
      </label>
      {!!terms && terms.trim().length < 3 && (
        <p role="alert">اكتب شروط العرض في ٣ حروف على الأقل.</p>
      )}
      {explain && (
        <div className="offer-preview">
          <strong>نص العرض اللي هيوصل للعميل</strong>
          <p className="whitespace">{message}</p>
          <small>
            <bdi dir="ltr">{message.length} / 1000</bdi>
          </small>
          {message.length > 1000 && <p role="alert">اختصر النص قبل النشر.</p>}
        </div>
      )}
      <button
        className="button"
        disabled={busy || invalid || terms.trim().length < 3}
      >
        نشر العرض للعميل
      </button>
    </form>
    <button type="button" className="text-link save-draft" disabled={busy} onClick={async () => {
      setSaving(true);
      setNotice("");
      try {
        const saved = await api<OfferDraft>("admin/jobs", {kind:"draft",number:quote.number,value:{total,terms,explain,amounts,version}}, "PATCH");
        setVersion(saved.version);
        savedDraft(saved);
        setNotice("اتحفظت المسودة للموظفين فقط. العميل لسه مش شايف العرض.");
      } catch (error) { setNotice((error as Error).message); } finally { setSaving(false); }
    }}>حفظ مسودة</button>
    {notice && <p role="status">{notice}</p>}
    </fieldset>
  );
}

export function QuoteDesk({
  convert, viewOrder, canConvert,
  quotes,
  published,
  reconcile,
  uncertain, setUncertain,
  savedDraft,
  initialFilter,
  initialQuery,
}: {
  convert: (quote: ReturnType<typeof staffView>)=>void;
  canConvert: (quote: ReturnType<typeof staffView>)=>boolean;
  viewOrder: (number:string)=>void;
  quotes: ReturnType<typeof staffView>[];
  published: (saved: ReturnType<typeof staffView>) => Promise<void>;
  reconcile: () => Promise<ReturnType<typeof staffView>[] | undefined>;
  uncertain: Attempts;
  setUncertain: React.Dispatch<React.SetStateAction<Attempts>>;
  savedDraft:(number:string,draft:OfferDraft)=>void;
  initialFilter: string;
  initialQuery: string;
}) {
  const [filter, setFilter] = useState(initialFilter);
  const [query, setQuery] = useState(initialQuery);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const visible = quotes.filter(
    (q) =>
      (!filter || q.status === filter) &&
      [q.number, q.name, q.phone]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <section className="stack quote-queue">
      <div className="grid two">
        <label>
          بحث بالاسم أو الرقم
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <label>
          حالة العرض
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">الكل</option>
            {Object.entries(quoteLabels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      {!visible.length && <p>مفيش عروض مطابقة حاليًا.</p>}
      {visible.map((q) => (
        <article key={q.number} className="panel stack brief">
          <div className="row between">
            <h2>{q.name}</h2>
            {isStaging() ? <StagingMessage channel="phone" /> : <a dir="ltr" href={`tel:${q.phone}`}>
              {q.phone}
            </a>}
            <time>{new Date(q.createdAt).toLocaleDateString("ar-EG")}</time>
          </div>
          <QuoteSummary quote={q} />
          {q.items.map((i, n) =>
            i.files.map((id, k) => (
              <a
                key={id}
                className="text-link"
                href={`/api/v1/admin/files/${id}`}
              >
                تحميل مرفق {k + 1} — البند {n + 1} · {i.title}
              </a>
            )),
          )}
          {q.status === "pending" && uncertain[q.number] && (
              <div className="notice stack quote-reconciliation" role="alert">
                <p>تعذّر تأكيد حالة العرض. حدّث القائمة قبل أي محاولة نشر جديدة.</p>
                <button className="button secondary" disabled={busy} onClick={async () => {
                  setBusy(true);
                  try {
                    const current = (await reconcile())?.find((entry) => entry.number === q.number);
                    if (!current) throw new Error("تعذّر تأكيد حالة العرض. جرّب تحديث الحالة تاني.");
                    const attempt = uncertain[q.number];
                    setUncertain((items) => { const copy = {...items}; delete copy[q.number]; return copy; });
                    setFilter("");
                    setQuery(q.number);
                    setMessage(!current.offer ? "العرض لسه بانتظار التسعير. راجع المسودة قبل النشر." :
                      current.offer.total === attempt.total && current.offer.message === attempt.message
                        ? "العرض محفوظ بالفعل. راجع الحالة الحالية من غير إعادة النشر."
                        : "في عرض محفوظ بتفاصيل مختلفة. راجع الشروط قبل التواصل مع العميل.");
                  } catch (error) {
                    setMessage((error as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}>تحديث الحالة</button>
              </div>
          )}
          {q.status === "pending" && <div hidden={!!uncertain[q.number]}>
              <OfferForm
                key={`${q.version}-${q.draft?.version??0}`}
                quote={q}
                busy={busy || !!uncertain[q.number]}
                savedDraft={draft=>{savedDraft(q.number,draft);setMessage("اتحفظت المسودة للموظفين فقط.");}}
                publish={async (total, message, draftVersion, terms, amounts) => {
                  setBusy(true);
                  setMessage("");
                  try {
                    const saved = await api<ReturnType<typeof staffView>>(
                      "admin/quotations",
                      { total, message:terms, amounts, number: q.number, version: q.version, draftVersion },
                      "PATCH",
                    );
                    await published(saved);
                    setFilter("");
                    setQuery(saved.number);
                    setMessage("العرض متاح للعميل في التتبّع. بلّغه بمراجعته.");
                  } catch {
                    setUncertain((items) => ({...items,[q.number]:{total,message}}));
                    setQuery(q.number);
                    setFilter("");
                    setMessage("لازم نتأكد من الحالة المحفوظة قبل أي نشر تاني.");
                  } finally {
                    setBusy(false);
                  }
                }}
              />
          </div>}
          {q.status === "accepted" && (q.orderNumber ?
            <button className="text-link" onClick={()=>viewOrder(q.orderNumber!)}>عرض الطلب المرتبط <bdi>{q.orderNumber}</bdi></button> :
            <div className="notice">
              <p>اتصل بالعميل لتأكيد خطوات التنفيذ والدفع. قبول العرض لا يبدأ الطباعة.</p>
              {canConvert(q) ? <button className="button" disabled={busy} onClick={()=>convert(q)}>راجع البنود وحوّل العرض لطلب</button> :
              <p>التحويل المباشر محتاج عنوان تسليم كامل ورقم موبايل صحيح ومنتجات بكميات متاحة. راجع التفاصيل مع العميل.</p>}
            </div>)}
          {isStaging() ? <StagingMessage channel="whatsapp" /> : <a
            className="text-link"
            href={quoteMessage(q, `2${q.phone}`)}
            target="_blank"
            rel="noreferrer"
          >
            {q.offer ? "ابعت عرض السعر على واتساب" : "متابعة مع العميل على واتساب"}
          </a>}
        </article>
      ))}
    </section>
  );
}
