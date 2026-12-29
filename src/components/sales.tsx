"use client";
import { useState } from "react";
import { api, egp, uploadFile, UnconfirmedResponse } from "@/lib/client";
import type { PublicCatalog } from "@/lib/pricing";
import type { orderView } from "@/lib/admin";
import type { LineInput } from "@/lib/schema";
import { deriveLineFields, firstLine, normalizeSelections, resolvedChoices } from "./options";
import { Options } from "./v2/choices";

type CatalogProduct = PublicCatalog["products"][number];
type SourceItem = Pick<ReturnType<typeof staffView>["items"][number], "product" | "quantity"> & {
  choices: { groupId: string; valueId: string }[];
  /** An earlier order's own size, paper and finishing. */
  same?: Partial<LineInput>;
};
const hasChoices = (product: CatalogProduct) => resolvedChoices(product).length > 0;
// A product with customer choices is ordered by the same choices, so staff and
// customers always get one price. Only the rest use the technical fields.
const initial = (product: CatalogProduct, item?: SourceItem): LineInput => {
  const line = firstLine(product, hasChoices(product));
  if (!item) return line;
  const groups = resolvedChoices(product);
  if (!groups.length) return { ...line, ...item.same, quantity: item.quantity };
  const asked = item.choices.map(({ groupId, valueId }) => ({ groupId, valueId }));
  const selectedChoices = normalizeSelections(groups, asked.length ? asked : line.selectedChoices);
  return { ...line, ...deriveLineFields(groups, selectedChoices), selectedChoices };
};
import { statusLabels } from "@/lib/schema";
import { isStaging, outcomeLabels, type DemoOutcome } from "@/lib/staging";
import { StagingPaymentSimulator } from "./staging-controls";
import type { staffView } from "@/lib/quotations";
import { QuoteSummary } from "./quote-summary";

export function PrintOrder({ order }: { order: ReturnType<typeof orderView> }) {
  const [kind, setKind] = useState("invoice");
  const job = kind === "job";
  const requestOnly = order.reviewOnly;
  if (!order.customer) return null;
  return (
    <div className="row">
      <select
        aria-label="المستند"
        value={kind}
        onChange={(e) => setKind(e.target.value)}
      >
        <option value="invoice">{requestOnly ? "ملخص طلب للمراجعة" : "فاتورة تجارية"}</option>
        {!requestOnly && <option value="job">أمر تشغيل</option>}
        <option value="quote">عرض سعر</option>
      </select>
      <button className="button secondary" onClick={() => window.print()}>
        طباعة
      </button>
      <article className="print-sheet" dir="rtl">
        <h1>
          مطبعتي ·{" "}
          {requestOnly ? "ملخص طلب للمراجعة — ليس فاتورة أو إذن تشغيل" : job
            ? "أمر تشغيل"
          : kind === "quote"
              ? "عرض سعر"
              : `فاتورة تجارية غير ضريبية${isStaging() ? " — اختبار فقط" : ""}`}
        </h1>
        <p>
          {order.number} ·{" "}
          {new Date(order.createdAt).toLocaleDateString("ar-EG-u-nu-latn")}
        </p>
        {job ? (
          <p>
            {statusLabels[order.status]} ·{" "}
            {order.proof?.approvedAt
              ? `المعاينة المعتمدة لكل البنود ${order.proof.id}`
              : "المعاينة غير معتمدة — لا تبدأ الطباعة"}
            <br />المسؤول: {order.job?.assignee || "لم يُحدد"} · موعد التجهيز: <bdi>{order.job?.due || "لم يُحدد"}</bdi>
            <br />{order.job?.checked && ['production','ready','shipped','delivered'].includes(order.status) ? "تمت مراجعة الجودة والكمية" : "الجودة والكمية بحاجة للمراجعة"}
            {order.paymentReversed && <strong> · توقف وراجع الحسابات</strong>}
          </p>
        ) : (
          <p>
            {order.customer.name} · {order.customer.phone} ·{" "}
            {order.shippingName} · {order.customer.address}
          </p>
        )}
        <table>
          <thead>
            <tr>
              <th>المنتج</th>
              <th>المواصفات</th>
              <th>الكمية</th>
              <th>{job ? "مرجع التصميم الأصلي" : "المبلغ"}</th>
            </tr>
          </thead>
          <tbody>
            {order.lines.map((line, i) => (
              <tr key={i}>
                <td>{line.productName}</td>
                <td>{line.options}{job && line.input?.artworkNote && <p>{line.input.artworkNote}</p>}</td>
                <td>{line.quantity}</td>
                <td>{job ? line.input?.uploadId : egp(line.price)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!job && (
          <>
            <p>
              الطباعة {egp(order.subtotal)} · الخصم {egp(order.discount)} ·
              الشحن {egp(order.shipping)}
            </p>
            <strong>{requestOnly ? "الإجمالي التقديري" : "الإجمالي"} {egp(order.total)}</strong>
            {kind === "invoice" && !requestOnly && !isStaging() && Number(order.money.paid) > 0 && (
              <p>المدفوع {egp(order.money.paid)} · {Number(order.money.rest) > 0 ? `الباقي ${egp(order.money.rest)}` : "مدفوع بالكامل"}</p>
            )}
            {kind === "invoice" && (
              <p>
                {requestOnly ? "لا دفع أو تحصيل على طلب للمراجعة" : isStaging()
                  ? order.payment === "cod" ? "الدفع عند الاستلام — اختبار فقط" : "وسيلة الدفع للاختبار فقط؛ لا تثبت تحصيل مبلغ حقيقي"
                  : order.paymentReversed ? "الدفع ملغي أو مسترد" : order.payment === "whatsapp"
                  ? "تأكيد على واتساب — بدون دفع أونلاين" : order.payment === "cod"
                  ? "الدفع عند الاستلام"
                  : order.payment === "paymob"
                    ? order.paymentVerified ? "تم تأكيد الدفع الإلكتروني" : order.paymentStarted ? "الدفع الإلكتروني بانتظار التأكيد" : "لم يبدأ الدفع الإلكتروني"
                  : order.paymentVerified
                    ? "تم تأكيد التحويل"
                    : "قيد المراجعة"}
              </p>
            )}
            {isStaging() && (order as typeof order & { demoPayment?: DemoOutcome }).demoPayment && (
              <p>
                نتيجة الدفع التجريبية: {outcomeLabels[(order as typeof order & { demoPayment: DemoOutcome }).demoPayment]}
              </p>
            )}
          </>
        )}
      </article>
    </div>
  );
}

type SaleLine = { line: LineInput; description: string; price: string; filename: string };
type Ticket = { number: string; total: string; token?: string; existing: boolean; demoPayment?: DemoOutcome };
type Submission = {
  lines: LineInput[];
  customer: {name:string; phone:string; address:string; email:string};
  shippingId:string;
  payment:string;
  idempotencyKey:string;
  expectedTotal:string;
  reviewId:string;
};
/** What an earlier order would look like if the customer asked for it again. */
function itemsOf(order: ReturnType<typeof orderView>): SourceItem[] {
  return order.lines.flatMap(({ input, quantity }) => {
    if (!input) return [];
    const { productId, sizeId, paperId, sides, finishingIds, packId, selectedChoices = [] } = input;
    return [{ product: productId, quantity, choices: selectedChoices, same: { sizeId, paperId, sides, finishingIds, ...(packId && { packId }) } }];
  });
}
export function QuickOrder({
  source, repeated, clearSource,
  catalog,
  refresh,
  onPending,
  openSection,
}: {
  source?: ReturnType<typeof staffView>;
  repeated?: ReturnType<typeof orderView>;
  clearSource: ()=>void;
  catalog: PublicCatalog;
  refresh: () => Promise<void>;
  onPending: (pending:boolean) => void;
  /** Guided setup links when the quick order cannot start yet. */
  openSection?: (section: "products" | "shipping") => void;
}) {
  // Products no longer sold directly are left out, and the note says so.
  const [items] = useState<SourceItem[]>(() => source?.items ??
    (repeated ? itemsOf(repeated).filter((item) => catalog.products.some((product) => product.id === item.product)) : []));
  const [line, setLine] = useState<LineInput | undefined>(
    () => {
      const item = items[0];
      const first = item ? catalog.products.find(p=>p.id===item.product) : catalog.products[0];
      return first && initial(first, item);
    },
  );
  const product = catalog.products.find((item) => item.id === line?.productId);
  const [lines, setLines] = useState<SaleLine[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [review, setReview] = useState<{
    catalog: PublicCatalog;
    total: string;
    reviewId: string;
    delivery: { id: string; fee: string; name: string };
  }>();
  // A dashboard refresh replaces the catalog. A preview started before that
  // refresh must never override the new delivery options or enable confirmation.
  const currentReview = review?.catalog === catalog ? review : undefined;
  const reviewedShipping = currentReview?.delivery;
  function invalidateReview() { setReview(undefined); }
  const [ticket, setTicket] = useState<Ticket>();
  const [pending, setPending] = useState<Submission>();
  const [submittedLines, setSubmittedLines] = useState<SaleLine[]>([]);
  const [missing, setMissing] = useState(false);
  const [productQuery, setProductQuery] = useState("");
  const [restore,setRestore]=useState<Submission>();
  const [earlier, setEarlier] = useState<Submission[]>([]);
  async function finish(result:Ticket) {
    setTicket(result);
    setPending(undefined);
    setSubmittedLines([]);
    onPending(true);
    setRestore(undefined);
    setEarlier([]);
    setMissing(false);
    try {await refresh();} catch {setError('اتسجّل الطلب، لكن قائمة الطلبات محتاجة تحديث.');}
  }
  async function submit(input:Submission) {
    setMissing(false);
    onPending(true);
    try {
      const result = await api<Ticket>('admin/orders',input);
      if (!result?.number || !result.total) throw new UnconfirmedResponse();
      await finish(result);
    } catch (e) {
      if(e instanceof UnconfirmedResponse) {
        if (!pending) setSubmittedLines(lines);
        setPending(input);
        return;
      }
      if (!pending) {
        onPending(earlier.length > 0);
        setPending(undefined);
      }
      throw e;
    }
  }
  async function lookup(input:Submission, earlierAttempt = false) {
    setMissing(false);
    const result = await api<{order:Ticket|null}>('admin/orders/recover',input).catch(error=>{
      if(error instanceof UnconfirmedResponse)throw new Error('الاتصال اتقطع أثناء التحقّق. جرّب التحقّق تاني.');
      throw error;
    });
    if(result?.order?.number && result.order.total)await finish(result.order);
    else if(result?.order===null) {
      if (earlierAttempt) setError('المحاولة دي لسه ما ظهرتش. راجع الطلبات قبل أي إرسال جديد.');
      else setMissing(true);
    }
    else throw new UnconfirmedResponse();
  }
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [progress, setProgress] = useState(0);
  const [designName, setDesignName] = useState("");
  async function run(fn: () => Promise<void>) {
    setError("");
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
      invalidateReview();
    } finally {
      setBusy(false);
    }
  }
  if (ticket)
    return (
      <section className="panel stack">
        <h2 tabIndex={-1} ref={el=>{el?.focus()}}>{ticket.existing ? 'الطلب مسجّل بالفعل' : 'تم تسجيل الطلب'} <bdi>{ticket.number}</bdi></h2>
        <strong>الإجمالي <bdi>{egp(ticket.total)}</bdi></strong>
        {ticket.token ? <><p>سلّم العميل رمز التتبّع الخاص لاعتماد التصميم</p>
        <code className="token" dir="ltr">
          {ticket.token}
        </code></> : <p>التصميم مرتبط بالطلب الأصلي. رمز التتبّع الخاص مش متاح هنا. راجع المسؤول لتنسيق اعتماد التصميم مع العميل.</p>}
        {isStaging() && ticket.token && (
          <StagingPaymentSimulator
            number={ticket.number}
            token={ticket.token}
            demoPayment={ticket.demoPayment}
            onOutcome={(demoPayment) => setTicket((current) => current?.number === ticket.number ? { ...current, demoPayment } : current)}
          />
        )}
        {error && <p role="status">{error}</p>}
        <button
          className="button secondary"
          disabled={busy}
          onClick={() => run(async () => {
            await refresh();
            setTicket(undefined);
            clearSource();
            onPending(false);
            setKey(crypto.randomUUID());
            setLines([]);
            invalidateReview();
            setLine(catalog.products[0] && initial(catalog.products[0]));
            setProgress(0);
            setError("");
          })}
        >
          ابدأ طلب تاني
        </button>
      </section>
    );
  const previousChecks = earlier.map((attempt, index) =>
    attempt.reviewId === pending?.reviewId ? null : (
      <button key={attempt.reviewId} type="button" className="text-link" disabled={busy}
        onClick={() => run(() => lookup(attempt, true))}>
        {index === 0 ? 'تحقّق من الطلب الأصلي' : `تحقّق من المحاولة رقم ${index + 1}`}
      </button>
    ));
  if (pending) return (
    <section className="panel stack sale-outcome" aria-busy={busy} aria-labelledby="sale-outcome">
      <h2 id="sale-outcome" tabIndex={-1} ref={el=>{el?.focus()}}>{busy ? 'جارٍ التحقّق من الطلب' : 'تسجيل الطلب لسه مش مؤكّد'}</h2>
      <p>خلّي الصفحة مفتوحة. تحقّق من الطلب الأصلي قبل أي إرسال جديد. مش محتاج ترفع التصميم تاني.</p>
      {submittedLines.map(item=><div key={item.line.uploadId}>{item.description} · <bdi>{item.filename}</bdi></div>)}
      <strong>الإجمالي بعد الشحن <bdi>{egp(pending.expectedTotal)}</bdi></strong>
      {error && <p role="alert" className="error">{error}</p>}
      <button type="button" className="button" disabled={busy} onClick={()=>run(()=>lookup(pending))}>تحقّق من تسجيل الطلب</button>
      {previousChecks}
      {missing && <><p role="status">الطلب لسه ما ظهرش. ممكن يكون الحفظ مستمر. تحقّق تاني أو أعد إرسال نفس البيانات بنفس المرجع.</p>
        <button type="button" className="button secondary" disabled={busy} onClick={()=>run(()=>submit(pending))}>إعادة إرسال نفس الطلب</button>
        <button type="button" className="text-link" disabled={busy} onClick={()=>{
          setEarlier(attempts => attempts.some(s => s.reviewId === pending.reviewId) ? attempts : [...attempts, pending]);
          setLines(submittedLines);setRestore(pending);setPending(undefined);setMissing(false);invalidateReview();
          setError('راجع الطلبات قبل التأكيد. هنحسب الإجمالي من جديد بنفس التصميم والمرجع.');
        }}>الرجوع لمراجعة السعر والبيانات</button></>}
    </section>
  );
  if (!product || !line || !catalog.shipping.length) {
    // Name exactly what is missing and link to its setup section.
    // Nothing is activated automatically — the owner decides.
    const missingProduct = !catalog.products.length || !product || !line;
    const missingShipping = !catalog.shipping.length;
    return (
      <section className="panel stack" aria-label="تجهيز الطلب السريع">
        <h2>الطلب السريع لسه مش جاهز</h2>
        <p>ناقص الآتي قبل ما تقدر تسجّل طلب سريع، ومفيش حاجة هتتفعّل لوحدها:</p>
        <ul>
          {missingProduct && (
            <li>
              مفيش منتج متاح للطلب السريع دلوقتي — فعّل منتج بسعر مباشر من قسم المنتجات.{" "}
              {openSection && <button type="button" className="text-link" onClick={() => openSection("products")}>افتح قسم المنتجات</button>}
            </li>
          )}
          {missingShipping && (
            <li>
              مفيش منطقة شحن مفعّلة — أضف منطقة شحن وفعّلها من قسم الشحن.{" "}
              {openSection && <button type="button" className="text-link" onClick={() => openSection("shipping")}>افتح قسم الشحن</button>}
            </li>
          )}
        </ul>
        <p className="muted">لحد ما تجهّزهم، طلبات العملاء بتتابع على واتساب كالمعتاد من غير طلب سريع.</p>
        {previousChecks}
        {error && <p role="alert">{error}</p>}
      </section>
    );
  }
  return (
    <>
    {source && <section className="panel stack">
      <h2>مراجعة طلب من عرض مقبول</h2><QuoteSummary quote={source}/>
      <p>أضف البنود بنفس الترتيب. راجع المقاسات والخامات والتشطيب والعنوان مع العميل وارفع التصميم النهائي لكل بند. مرفقات العرض للمراجعة فقط.</p>
      <button className="text-link" disabled={busy || !!earlier.length} onClick={()=>{if(!lines.length || window.confirm('تخرج من التحويل وتترك البنود الحالية؟'))clearSource()}}>إلغاء التحويل</button>
    </section>}
    {repeated && <section className="panel stack">
      <h2>تكرار الطلب <bdi dir="ltr">{repeated.number}</bdi></h2>
      <p>الاختيارات وبيانات العميل جاهزة زي المرة اللي فاتت، والسعر هيتحسب بأسعار النهاردة. راجعهم وارفع التصميم{items.length > 1 && ` لكل بند من ${items.length} بنود`}.</p>
      {items.length < repeated.lines.length && <p className="notice">فيه منتج من الطلب القديم مش متاح للبيع المباشر دلوقتي، فمش موجود هنا.</p>}
      <button type="button" className="text-link" disabled={busy || !!earlier.length} onClick={()=>{if(!lines.length || window.confirm('تسيب التكرار والبنود اللي اتضافت؟'))clearSource()}}>ابدأ طلب فاضي بدل كده</button>
    </section>}
    <div className="grid two">
      <form
        className="panel stack"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const file = new FormData(form).get("design");
          if (file instanceof File)
            run(async () => {
              const quote = await api<{ price: string; options: string }>(
                "quote",
                line,
              );
              setProgress(0);
              const { id } = await uploadFile(file, "design", setProgress);
              setLines([
                ...lines,
                {
                  line: { ...line, uploadId: id },
                  filename: file.name,
                  price: quote.price,
                  description: `${product.name} · ${line.quantity} · ${quote.options}`,
                },
              ]);
              invalidateReview();
              const next = items[lines.length+1];
              const nextProduct = next && catalog.products.find(p=>p.id===next.product);
              if (nextProduct) setLine(initial(nextProduct, next));
              form.reset();
              setDesignName("");
            });
        }}
      >
        <label className="field">
          دور على منتج
          <input type="search" value={productQuery} placeholder="اكتب اسم المنتج…"
            onChange={(event) => setProductQuery(event.target.value)} />
        </label>
        <div className="row">
          {catalog.products.filter((p) => !productQuery.trim() || p.name.includes(productQuery.trim())).slice(0, 24).map((p) => (
            <button
              key={p.id}
              className={`button ${p === product ? "" : "secondary"}`}
              type="button"
              onClick={() => setLine(initial(p))}
            >
              {p.name}
            </button>
          ))}
        </div>
        <Options line={line} product={product} change={setLine} />
        {!product.listed && !hasChoices(product) && (
          <>
            <label className="field">
              المقاس
              <select
                value={line.sizeId}
                onChange={(e) => setLine({ ...line, sizeId: e.target.value })}
              >
                {catalog.sizes
                  .filter((x) => product.sizeIds.includes(x.id))
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
              </select>
            </label>
            <label className="field">
              الورق
              <select
                value={line.paperId}
                onChange={(e) => setLine({ ...line, paperId: e.target.value })}
              >
                {catalog.papers
                  .filter((x) => product.paperIds.includes(x.id))
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
              </select>
            </label>
            <label className="field">
              الكمية
              <select
                value={line.quantity}
                onChange={(e) =>
                  setLine({ ...line, quantity: Number(e.target.value) })
                }
              >
                {product.quantities.map((q) => (
                  <option key={q}>{q}</option>
                ))}
              </select>
            </label>
            <label className="field">
              عدد الأوجه
              <select
                value={line.sides}
                onChange={(e) =>
                  setLine({ ...line, sides: Number(e.target.value) as 1 | 2 })
                }
              >
                {product.sides.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            {catalog.finishing
              .filter((x) => product.finishingIds.includes(x.id))
              .map((x) => (
                <label key={x.id}>
                  <input
                    type="checkbox"
                    checked={line.finishingIds.includes(x.id)}
                    onChange={(e) =>
                      setLine({
                        ...line,
                        finishingIds: e.target.checked
                          ? [...line.finishingIds, x.id]
                          : line.finishingIds.filter((id) => id !== x.id),
                      })
                    }
                  />{" "}
                  {x.name}
                </label>
              ))}
          </>
        )}
        <label className="upload-box">
          ملف التصميم
          <input
            name="design"
            type="file"
            className="picker-input"
            required
            accept=".pdf,.ai,.psd,.png,.jpg,.jpeg"
            onChange={(event) => setDesignName(event.target.files?.[0]?.name ?? "")}
          />
          <span className="picker-action">اختار الملف</span>
          <small role="status">{designName ? <bdi>{designName}</bdi> : "PDF أو AI أو PSD أو PNG أو JPG، حتى 20 ميجا"}</small>
        </label>
        {busy && <progress value={progress} max={100} />}
        <button
          className="button secondary"
          disabled={busy || lines.length >= (source?.items.length ?? 20)}
        >
          أضف للطلب
        </button>
      </form>
      <form
        className="panel stack"
        onChange={invalidateReview}
        onSubmit={(e) => {
          e.preventDefault();
          const values = new FormData(e.currentTarget);
          const input = {
            ...(source && {sourceQuote:{number:source.number,version:source.version}}),
            lines: lines.map((x) => x.line),
            customer: {
              name: String(values.get("name") || ""),
              phone: String(values.get("phone") || ""),
              email: "",
              address: String(values.get("address") || ""),
            },
            shippingId: String(values.get("shipping") || ""),
            payment: "whatsapp",
            idempotencyKey: key,
          };
          run(async () => {
            if (!currentReview) {
              const review = await api<{ total: string; shipping:string; shippingName:string; shippingId:string; reviewId: string; lines: {productName:string;options:string;price:string}[] }>("orders/preview", input);
              setLines(lines.map(({line,filename}, index) => {
                const {productName,options,price}=review.lines[index];
                return {line,price,filename,description:`${productName} · ${line.quantity} · ${options}`};
              }));
              setReview({catalog, total:review.total, reviewId:review.reviewId,
                delivery:{id:review.shippingId,fee:review.shipping,name:review.shippingName}});
            }
            else {
                await submit({ ...input, ...(source && {confirmedTerms:values.has('confirmedTerms')}), expectedTotal: currentReview.total, reviewId: currentReview.reviewId });
            }
          });
        }}
      >
        <fieldset className="stack" disabled={busy} style={{margin:0,padding:0,border:0,minWidth:0}}>
        <h2>تأكيد الطلب على واتساب{isStaging() ? " — اختبار فقط" : ""}</h2>
        {isStaging() && <p className="notice">طلب تجريبي فقط. مش هيتم دفع أو تحصيل مبلغ حقيقي.</p>}
        {!lines.length && <p>اختار المنتج وأضف التصميم.</p>}
        {lines.map((x, i) => (
          <div key={x.line.uploadId}>
            {x.description} · {egp(x.price)} · <bdi className="[overflow-wrap:anywhere]">{x.filename}</bdi>{" "}
            <button
              type="button"
              className="text-link"
              onClick={() => {
                setLines(lines.filter((_, j) => j !== i));
                invalidateReview();
              }}
            >
              إزالة
            </button>
          </div>
        ))}
        <label>
          اسم العميل
          <input name="name" defaultValue={restore?.customer.name ?? source?.name ?? repeated?.customer?.name} readOnly={!!source} required />
        </label>
        <label>
          الموبايل
          <input name="phone" defaultValue={restore?.customer.phone ?? source?.phone ?? repeated?.customer?.phone} readOnly={!!source} required type="tel" />
        </label>
        <label>
          المحافظة
          <select name="shipping" defaultValue={restore?.shippingId}>
            {catalog.shipping.map((s) => (
              <option key={s.id} value={s.id}>
                {reviewedShipping?.id === s.id ? `${reviewedShipping.name} · ${egp(reviewedShipping.fee)}` : `${s.name} · ${egp(s.fee)}`}
              </option>
            ))}
          </select>
        </label>
        <label>
          العنوان
          <input name="address" defaultValue={restore?.customer.address ?? source?.destination ?? repeated?.customer?.address} minLength={10} required />
        </label>
        {previousChecks}
        {review && !currentReview && <p role="status">اتحدّثت البيانات. راجع الشحن والإجمالي من جديد.</p>}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {source && currentReview && <label className="row"><input name="confirmedTerms" type="checkbox" required onChange={e=>e.stopPropagation()}/>راجعت كل المواصفات والملفات ومبالغ البنود والتسليم مع العميل وتأكدت من مطابقتها للعرض.</label>}
        <button className="button" disabled={busy || !lines.length || (!!source && lines.length!==source.items.length)}>
          {currentReview ? `تأكيد الطلب ${egp(currentReview.total)}` : "راجع الإجمالي"}
        </button>
        </fieldset>
      </form>
    </div>
    </>
  );
}
