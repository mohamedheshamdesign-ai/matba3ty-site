"use client";
import { isStaging } from "@/lib/staging";
import { StagingMessage } from "./staging-message";
import { useEffect, useState } from "react";
import type { staffView } from "@/lib/quotations";
import { api, egp, UnconfirmedResponse } from "@/lib/client";
import { offerTotalName, QuoteSummary, quoteLabels, quoteMessage, sayDay } from "./quote-summary";
import { dayPassed, shopDay } from "@/lib/books";
import { MoneyInput } from "./money";
import { RecordMissing } from "./record-missing";
import { AdminLink } from "./admin-link";
import { ask } from "./confirm-dialog";
import { PrivateLinkButton } from "./private-link-button";
import { ArrowRight, Undo2 } from "lucide-react";
import type { OfferDraft } from "@/lib/job-management";
type Promised = { validUntil: string; leadTime: string; deposit: string };
type Attempts = Record<string, {total:string;message:string}>;

function piastres(value: string) {
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(value)) return;
  const [whole, fraction = ""] = value.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

/** What staff typed for an offer and have not published or saved yet. Only
 * offers that differ from their saved draft are in it. */
type Unsent = { total: string; terms: string; explain: boolean; amounts: string[]; version: number; promise: Promised };
export type UnsentOffers = Map<string, Unsent>;

function OfferForm({
  quote,
  unsent, id,
  busy,
  publish,
  savedDraft,
}: {
  quote: ReturnType<typeof staffView>;
  unsent: UnsentOffers; id: string;
  busy: boolean;
  publish: (total: string, message: string, draftVersion: number, terms:string, amounts:string[]|undefined, promise: Promised) => Promise<void>;
  savedDraft:(draft:OfferDraft)=>void;
}) {
  // A newer draft from another device wins over what was left here.
  const [kept] = useState(() => {
    const left = unsent.get(id);
    return left && left.version >= (quote.draft?.version ?? 0) ? left : undefined;
  });
  const [total, setTotal] = useState(kept?.total ?? quote.draft?.total ?? "");
  const [terms, setTerms] = useState(kept?.terms ?? quote.draft?.terms ?? "");
  const [promise, setPromise] = useState<Promised>(kept?.promise ?? {
    validUntil: quote.draft?.validUntil ?? "", leadTime: quote.draft?.leadTime ?? "", deposit: quote.draft?.deposit ?? "",
  });
  const tooMuch = Number(promise.deposit) > Number(total) && Number(total) > 0;
  const [explain, setExplain] = useState(kept?.explain ?? quote.draft?.explain ?? false);
  const [version, setVersion] = useState(quote.draft?.version || 0);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [amounts, setAmounts] = useState<string[]>(() =>
    kept?.amounts ?? quote.draft?.amounts ?? Array(quote.items.length + 1).fill(""),
  );
  const draft = quote.draft;
  const typed = total !== (draft?.total ?? "") || terms !== (draft?.terms ?? "") || explain !== (draft?.explain ?? false)
    || promise.validUntil !== (draft?.validUntil ?? "") || promise.leadTime !== (draft?.leadTime ?? "") || promise.deposit !== (draft?.deposit ?? "")
    || amounts.some((amount, index) => amount !== (draft?.amounts?.[index] ?? ""));
  useEffect(() => {
    if (typed) unsent.set(id, { total, terms, explain, amounts, version, promise });
    else unsent.delete(id);
  }, [unsent, id, typed, total, terms, explain, amounts, version, promise]);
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
  const invalid = message.length > 1000 || (explain && difference !== 0) || tooMuch || !delivered;
  return (
    <fieldset className="quote-edit stack" disabled={saving}>
    <form
      className="stack"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!busy && !invalid && terms.trim().length >= 3)
          await publish(total, message, version, terms.trim(),explain?amounts:undefined,promise);
      }}
    >
      <label>
        {offerTotalName} بالجنيه
        <MoneyInput name="total" required value={total} onChange={setTotal} disabled={busy} />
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
                <MoneyInput
                  name="amount"
                  required
                  value={value}
                  onChange={(next) => setAmounts(amounts.map((amount, n) => n === index ? next : amount))}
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
      <div className="editor-grid">
        <label>العرض ساري لحد<input type="date" min={shopDay()} value={promise.validUntil} disabled={busy} onChange={(e) => setPromise({ ...promise, validUntil: e.target.value })} /></label>
        <label>هيجهز في<input maxLength={80} placeholder="مثلًا: 4 أيام شغل" value={promise.leadTime} disabled={busy} onChange={(e) => setPromise({ ...promise, leadTime: e.target.value })} /></label>
        <label>العربون المطلوب بالجنيه<MoneyInput placeholder="سيبه فاضي لو مفيش" value={promise.deposit} disabled={busy} onChange={(deposit) => setPromise({ ...promise, deposit })} /></label>
      </div>
      {tooMuch && <p className="error" role="status">العربون أكبر من إجمالي العرض.</p>}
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
        <p role="alert">اكتب شروط العرض في 3 حروف على الأقل.</p>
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
        const saved = await api<OfferDraft>("admin/jobs", {kind:"draft",number:quote.number,value:{total,terms,explain,amounts,version,...promise}}, "PATCH");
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
  unsent, owner,
  convert, viewOrder,
  quotes,
  published,
  reconcile,
  uncertain, setUncertain,
  savedDraft,
  initialFilter,
  initialQuery,
  record,
  showRecord,
}: {
  /** The quote the address names. */
  record?: string;
  showRecord: (number?: string) => void;
  /** Kept by the dashboard, so another page does not lose a typed offer. */
  unsent: UnsentOffers;
  owner: string;
  convert: (quote: ReturnType<typeof staffView>)=>void;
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
  const [query, setQuery] = useState(initialQuery === record ? "" : initialQuery);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  // Every offer opened stays mounted, so a half-written price is still there
  // after a look at the list.
  const current = record ?? "";
  const [opened, setOpened] = useState<string[]>([]);
  if (current && !opened.includes(current)) setOpened([...opened, current]);
  const show = (number: string) => {
    setMessage("");
    showRecord(number || undefined);
  };
  const visible = quotes.filter(
    (q) =>
      (!filter || q.status === filter) &&
      [q.number, q.name, q.phone]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  if (current && !quotes.some((q) => q.number === current)) return <RecordMissing what={`عرض السعر ${current}`} back={() => show("")} />;
  return (
    <section className="stack quote-queue">
      {!current && !!quotes.length && <div className="list-filters">
        <label className="list-search"><span className="sr-only">بحث بالاسم أو الرقم</span>
          <input type="search" value={query} placeholder="ابحث بالاسم أو الموبايل أو رقم العرض…" onChange={(e) => setQuery(e.target.value)} />
        </label>
        <select aria-label="حالة العرض" value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">كل الحالات</option>
          {Object.entries(quoteLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </div>}
      {!current && !visible.length && <p className="admin-empty" role="status">{quotes.length ? "مفيش عروض كده. غيّر البحث أو الحالة." : "لسه محدش طلب عرض سعر. أول طلب من صفحة «اطلب عرض سعر» هيظهر هنا."}</p>}
      {!current && !!visible.length && <div className="admin-table-wrap">
        <table className="admin-table">
          <thead><tr><th>العميل</th><th>طالب إيه</th><th>التاريخ</th><th>السعر</th><th>الحالة</th><th><span className="sr-only">افتح</span></th></tr></thead>
          <tbody>
            {visible.map((q) => (
              <tr key={q.number}>
                <td data-label="العميل"><AdminLink className="cell-link" to={{ tab: "quotations", record: q.number }} go={() => show(q.number)}><bdi>{q.name}</bdi></AdminLink><small className="lead-when" dir="ltr">{q.number}</small></td>
                <td data-label="طالب إيه"><span>{(!q.items[0]?.product && q.items[0]?.notes.split("\n")[0].slice(0, 60)) || q.items[0]?.title} × {q.items[0]?.quantity}{q.items.length > 1 && <small> و{q.items.length - 1} كمان</small>}{q.items[0]?.choicesSummary && <small className="lead-when">{q.items[0].choicesSummary}</small>}</span></td>
                <td data-label="التاريخ">{new Date(q.createdAt).toLocaleDateString("ar-EG-u-nu-latn", { day: "numeric", month: "long" })}</td>
                <td data-label="السعر">{q.offer ? <bdi>{egp(q.offer.total)}</bdi> : q.draft?.total ? <small>مسودة</small> : "—"}</td>
                <td data-label="الحالة"><span className="lead-status" data-tone={{ pending: "orange", offered: "violet", accepted: "green", declined: "red" }[q.status]}>{quoteLabels[q.status]}</span></td>
                <td className="cell-action"><AdminLink className={q.status === "pending" ? "button" : "button secondary"} aria-label={`${q.status === "pending" ? "سعّره" : "افتحه"}: عرض ${q.number}`} to={{ tab: "quotations", record: q.number }} go={() => show(q.number)}>{q.status === "pending" ? "سعّره" : "افتحه"}</AdminLink></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>}
      {current && <button type="button" className="text-link admin-back" onClick={() => show("")}><ArrowRight size={16} aria-hidden />كل العروض</button>}
      {message && <p className="notice" role="status">{message}</p>}
      {quotes.filter((q) => opened.includes(q.number)).map((q) => (
        <article key={q.number} className="panel stack brief" style={q.number === current ? undefined : { display: "none" }}>
          <div className="row between">
            <h2>{q.name}</h2>
            {isStaging() ? <StagingMessage channel="phone" /> : <a dir="ltr" href={`tel:${q.phone}`}>
              {q.phone}
            </a>}
            <time>{new Date(q.createdAt).toLocaleDateString("ar-EG-u-nu-latn")}</time>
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
                unsent={unsent} id={`${owner}:${q.number}:${q.version}`}
                busy={busy || !!uncertain[q.number]}
                savedDraft={draft=>{savedDraft(q.number,draft);setMessage("اتحفظت المسودة للموظفين فقط.");}}
                publish={async (total, message, draftVersion, terms, amounts, promise) => {
                  setBusy(true);
                  setMessage("");
                  try {
                    const saved = await api<ReturnType<typeof staffView>>(
                      "admin/quotations",
                      { total, message:terms, amounts, number: q.number, version: q.version, draftVersion, ...promise },
                      "PATCH",
                    );
                    await published(saved);
                    setMessage("العرض جاهز. جهّز رابطه وابعته للعميل.");
                  } catch (error) {
                    // A clear refusal has a reason; only a lost reply is uncertain.
                    if (!(error instanceof UnconfirmedResponse)) {
                      setMessage((error as Error).message);
                      return;
                    }
                    setUncertain((items) => ({...items,[q.number]:{total,message}}));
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
              <p>العميل وافق. كمّل عنوانه والعربون، والطلب هيتسجّل بنفس سعر العرض.</p>
              <button className="button" disabled={busy} onClick={()=>convert(q)}>حوّل العرض لطلب</button>
            </div>)}
          {(q.status === "offered" || q.status === "declined") && <div className="job-actions">
            {q.status === "offered" && dayPassed(q.offer?.validUntil) && <p className="notice">العرض انتهى {sayDay(q.offer!.validUntil!)}. اسحبه وابعت واحد محدّث.</p>}
            {q.status === "offered" && !isStaging() && <PrivateLinkButton kind="quote" number={q.number} phone={q.phone}
              message={`أهلًا ${q.name}، ده عرض السعر بتاعك ${q.number}. افتحه ووافق عليه من هنا:`} />}
            <button type="button" className="button secondary" disabled={busy} onClick={async () => {
              if (q.status === "offered" && !(await ask({ title: `تسحب العرض ${q.number} وتعدّله؟`, effect: "العميل مش هيقدر يوافق عليه لحد ما تنشر الجديد.", yes: "اسحبه وعدّله" }))) return;
              setBusy(true); setMessage("");
              try {
                await published(await api<ReturnType<typeof staffView>>("admin/quotations", { action: "withdraw", number: q.number, version: q.version }, "PATCH"));
                setMessage("اتسحب العرض. عدّله وانشره تاني.");
              } catch (error) { setMessage((error as Error).message); } finally { setBusy(false); }
            }}><Undo2 size={16} aria-hidden="true" />اسحب العرض وعدّله</button>
          </div>}
          {!!q.earlierOffers.length && <details className="entry-more">
            <summary>عروض قبل كده ({q.earlierOffers.length})</summary>
            <ul>{q.earlierOffers.map((offer) => <li key={offer.until}><bdi>{egp(offer.total)}</bdi> · {offer.status === "declined" ? "العميل رفضه" : "اتسحب"} {sayDay(shopDay(offer.until))}</li>)}</ul>
          </details>}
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
