"use client";
import { isPrelaunch } from "@/lib/prelaunch";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import Link from "next/link";
import type { PublicCatalog } from "@/lib/pricing";
import { customerStatus, statusName, type DeliveryWay } from "@/lib/order-status";
import { dayPassed } from "@/lib/books";
import { readPrivateLink } from "@/lib/private-link";
import type { OrderStatus } from "@/lib/schema";
import { isStaging, outcomeLabels, type DemoOutcome } from "@/lib/staging";
import { StoreFrame } from "./v2/storefront";
import { readCart, updateCart, type CartItem } from "./v2/cart";
import { RecentOrders } from "./v2/recent-orders";
import { api, egp, egpOff } from "@/lib/client";
import { QuoteSummary, quoteMessage, quoteLabels, type Quote } from "./quote-summary";
import { StagingPaymentSimulator } from "./staging-controls";
import { StagingMessage } from "./staging-message";
import { appendUniqueByKey } from "@/lib/cart-items";
import { whatsappUrl } from "@/lib/whatsapp-order";
import { WhatsAppLeadLink } from "./whatsapp-lead-link";

export function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="button secondary copy-button"
      aria-label={label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch { /* clipboard unavailable; value stays visible to copy manually */ }
      }}
    >
      {copied ? "اتنسخ ✓" : "نسخ"}
    </button>
  );
}
// One client-side navigation only. The private code may arrive after the # of
// a private link, which no server sees; it leaves the address at once.

let trackingHandoff = "";
const tidyNumber = (value: string) => value.replace(/\s+/g, "").toUpperCase();
interface Tracked {
  delivery?: DeliveryWay;
  typedPrice?: true;
  reviewOnly: boolean;
  payment: string;
  paymentVerified: boolean;
  paymentStarted?: boolean;
  paymentReversed?: boolean;
  demoPayment?: DemoOutcome;
  proof?: { id: string; feedback?: string; approvedAt?: string };
  number: string;
  status: OrderStatus;
  history: { status: OrderStatus; date: string }[];
  shipping: string;
  discount: string;
  total: string;
  createdAt: string;
  lines: {
    productName: string;
    options: string;
    quantity: number;
    price: string;
  }[];
}

export function Tracking({ catalog }: { catalog: PublicCatalog }) {
  const [number, setNumber] = useState("");
  const [token, setToken] = useState("");
  const [order, setOrder] = useState<Tracked>();
  const [quoteAccess, setQuoteAccess] = useState<{ orderNumber: string; sourceQuote: { number: string; token: string } }>();
  const [latestStatuses, setLatestStatuses] = useState<
    Record<string, OrderStatus>
  >({});
  function showOrder(result: Tracked) {
    setOrder(result);
    setLatestStatuses((previous) => ({
      ...previous,
      [result.number]: result.status,
    }));
  }
  const [reviewed, setReviewed] = useState("");
  const [feedback, setFeedback] = useState("");
  const [history, setHistory] = useState<{
    orders: { number: string; status: OrderStatus; delivery?: DeliveryWay }[];
    quotes: { number: string; status: Quote["status"] }[];
  }>();
  const [quote, setQuote] = useState<Quote>();
  const [qNumber, setQNumber] = useState("");
  const [qToken, setQToken] = useState("");
  const [authorizedQuote, setAuthorizedQuote] = useState<{ number: string; token: string }>();
  const [qError, setQError] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [showQuoteToken, setShowQuoteToken] = useState(false);
  async function reviewQuote(
    decision?: "accepted" | "declined",
    reference = qNumber,
    code = qToken,
  ) {
    setBusy(true);
    setQError("");
    if (!decision) { setQuote(undefined); setAuthorizedQuote(undefined); }
    try {
      const result = await api<Quote>(
        "quotations",
        {
          number: reference,
          token: code,
          action: "lookup",
          version: decision ? quote?.version : undefined,
          decision,
        },
        decision ? "PATCH" : "POST",
      );
      setQuote(result);
      setAuthorizedQuote({ number: result.number, token: code });
      setHistory(
        (prev) =>
          prev && {
            ...prev,
            quotes: prev.quotes.map((q) =>
              q.number === result.number ? { ...q, status: result.status } : q,
            ),
          },
      );
    } catch (err) {
      // A refused answer keeps the offer on the page, in its newest state.
      const latest = decision && await api<Quote>("quotations", { number: reference, token: code, action: "lookup" }).catch(() => undefined);
      setQError(!latest || latest.status === quote?.status && latest.version === quote?.version ? (err as Error).message
        : latest.status === "pending" ? "المطبعة بتعدّل العرض ده دلوقتي. افتح الرابط تاني بعد شوية وهتلاقي العرض الجديد."
        : latest.status === "offered" ? "العرض اتغيّر. ده آخر نسخة منه، راجعها قبل ما توافق." : "ده آخر وضع للعرض.");
      if (!decision) setAuthorizedQuote(undefined);
      if (latest || !decision) setQuote(latest || undefined);
    } finally {
      setBusy(false);
    }
  }
  async function respond(
    action: "download" | "revise" | "approve" | "reorder",
  ) {
    if (!order) return;
    const data = {
      number: order.number,
      token,
      ...(quoteAccess?.orderNumber === order.number && { sourceQuote: quoteAccess.sourceQuote }),
      action,
      proofId: order.proof?.id,
      feedback,
    };
    setBusy(true);
    setError("");
    try {
      if (action === "reorder") {
        const cart = readCart();
        const storageKey = `mt_reorder_${order.number}`;
        let saved: string | null;
        try {
          saved = localStorage.getItem(storageKey);
          if (saved && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(saved))
            throw new Error("تعذّر استعادة محاولة إعادة الطلب. راجع السلة قبل المتابعة.");
        } catch (cause) {
          if (cause instanceof Error && cause.message.includes("تعذّر استعادة")) throw cause;
          throw new Error("تعذّر استعادة محاولة إعادة الطلب. راجع السلة قبل المتابعة.");
        }
        if (!saved && cart.length + order.lines.length > 20)
          throw new Error("السلة تسع 20 منتج. راجع السلة الأول.");
        const reorderKey = saved || crypto.randomUUID();
        if (!saved) {
          try { localStorage.setItem(storageKey, reorderKey); }
          catch { throw new Error("تعذّر حفظ محاولة إعادة الطلب. أعد المحاولة بعد تفعيل التخزين المحلي."); }
        }
        const { items } = await api<{ items: CartItem[] }>(
          "tracking",
          { ...data, reorderKey },
          "PATCH",
        );
        await updateCart(current => {
          const next = appendUniqueByKey(current, items);
          if (next.length > 20)
            throw new Error("السلة تسع 20 منتج. راجع السلة الأول.");
          return next;
        });
        localStorage.removeItem(storageKey);
        // A new page, so the shop opens with its own page policy again.
        window.location.assign("/cart"); // eslint-disable-line @next/next/no-location-assign-relative-destination
      } else if (action === "download") {
        const response = await fetch("/api/v1/tracking", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        });
        if (!response.ok) throw new Error("حدّث الطلب وحمّل المعاينة من جديد.");
        const link = document.createElement("a");
        if (response.headers.get("content-type")?.includes("json"))
          link.href = (await response.json()).url;
        else {
          const blob = await response.blob();
          link.href = URL.createObjectURL(blob);
          link.download = `${order.number}.${blob.type.split("/")[1]}`;
          setTimeout(() => URL.revokeObjectURL(link.href), 60000);
        }
        link.click();
        setReviewed(order.proof!.id);
      } else showOrder(await api<Tracked>("tracking", data, "PATCH"));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // Someone who pressed a private link came for that one record, not for a form.
  const [linked, setLinked] = useState(false);
  const hideForms = linked && (busy || !!quote || !!order);
  const openPrivateLink = useEffectEvent(() => {
    const link = readPrivateLink(window.location.hash);
    if (!link) return;
    window.history.replaceState(null, "", window.location.pathname);
    setLinked(true); setQuote(undefined); setOrder(undefined);
    if (link.kind === "quote") {
      setQNumber(link.number); setQToken(link.token);
      void reviewQuote(undefined, link.number, link.token)
        .then(() => window.scrollTo(0, 0));
    } else {
      setNumber(link.number); setToken(link.token);
      void lookupOrder(link.number, link.token);
    }
  });
  const numberInput = useRef<HTMLInputElement>(null);
  const quoteInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // On a slow phone the customer can type before the page is ready. Keep it.
    const typed = tidyNumber(numberInput.current?.value ?? "");
    const typedQuote = tidyNumber(quoteInput.current?.value ?? "");
    const timer = window.setTimeout(() => {
      if (typed) setNumber((current) => current || typed);
      if (typedQuote) setQNumber((current) => current || typedQuote);
      const requested = trackingHandoff;
      trackingHandoff = "";
      openPrivateLink();
      if (requested && !typed) setNumber(requested);
      try {
        const last = JSON.parse(
          localStorage.getItem("mt_last_order") || "null",
        );
        if (last?.number) setNumber((current) => current || last.number);
      } catch {}
      void api<NonNullable<typeof history>>("history", {})
        .then((recent) => {
          setHistory(recent);
          setNumber((n) => n || recent.orders[0]?.number || "");
          setQNumber((n) => n || recent.quotes[0]?.number || "");
        })
        .catch(() => setHistory(undefined));
    }, 0);
    // The same tab may receive another link after the page is open.
    const opened = () => openPrivateLink();
    window.addEventListener("hashchange", opened);
    return () => { window.clearTimeout(timer); window.removeEventListener("hashchange", opened); };
  }, []);
  async function lookupOrder(reference = number, code = token) {
    setBusy(true);
    setError("");
    setOrder(undefined);
    setQuoteAccess(undefined);
    try {
      showOrder(await api<Tracked>("tracking", { number: reference, token: code }));
    } catch (error) {
      setError((error as Error).message);
      setOrder(undefined);
      // The usual fix is the private code from another device: reveal it.
      if (!code) setShowToken(true);
    } finally {
      setBusy(false);
    }
  }
  const shopWhatsApp = (text: string) =>
    catalog.settings.whatsapp
      ? whatsappUrl(catalog.settings.whatsapp, text)
      : undefined;
  return (
    <StoreFrame catalog={catalog}>
      <div className="tracking-wrap stack">
        <div>
          <div className="eyebrow">معاك خطوة بخطوة</div>
          <h1 className="page-title">{hideForms && !order ? "عرض السعر بتاعك" : "طلبك وصل لفين؟"}</h1>
          <p className="muted" hidden={hideForms}>
            اكتب رقم الطلب اللي وصلك بعد التأكيد، وهنقولك هو فين دلوقتي.
          </p>
          <a className="text-link" href="#quotes" hidden={hideForms}>
            عندك عرض سعر؟ تابعه من هنا
          </a>
        </div>
        {!hideForms && !!history?.orders.length && (
          <section className="stack" aria-label="آخر طلباتك">
            <h2>آخر طلباتك على الجهاز ده</h2>
            <div className="recent-orders">
              {history.orders.map((o) => (
                <button
                  className="recent-order-card"
                  key={o.number}
                  disabled={busy}
                  onClick={() => {
                    setNumber(o.number);
                    setToken("");
                    setFeedback("");
                    setReviewed("");
                    void lookupOrder(o.number, "");
                  }}
                >
                  <strong dir="ltr">{o.number}</strong>
                  <span>{customerStatus({ ...o, status: latestStatuses[o.number] ?? o.status })}</span>
                  <small>تابع الطلب ده ↖</small>
                </button>
              ))}
            </div>
          </section>
        )}
        {hideForms && busy && !quote && !order && <p role="status">جاري الفتح…</p>}
        <form
          className="panel stack"
          hidden={hideForms}
          onSubmit={(event) => {
            event.preventDefault();
            void lookupOrder();
          }}
        >
          <label className="field track-number-field">
            رقم الطلب
            <input
              ref={numberInput}
              required
              dir="ltr"
              value={number}
              disabled={busy}
              maxLength={40}
              placeholder="MT-A1B2C3D4E5"
              autoComplete="off"
              onChange={(event) => {
                setOrder(undefined);
                setNumber(tidyNumber(event.target.value));
                setFeedback("");
                setReviewed("");
              }}
            />
          </label>
          {showToken ? (
            <label className="field">
              رمز التتبّع
              <input
                dir="ltr"
                value={token}
                disabled={busy}
                type="password"
                autoComplete="off"
                maxLength={64}
                onChange={(event) => {
                  setOrder(undefined);
                  setToken(event.target.value.trim());
                }}
              />
              <small>
                الرمز ده بيحمي طلبك. لو وصلك رابط متابعة على واتساب، افتحه
                على طول ومش هتحتاج تكتب حاجة.
              </small>
            </label>
          ) : (
            <button
              type="button"
              className="text-link track-token-toggle"
              onClick={() => setShowToken(true)}
            >
              بتتابع من موبايل أو جهاز تاني؟ اكتب رمز التتبّع
            </button>
          )}
          <button disabled={busy} className="button">
            {busy ? "جاري البحث…" : "تتبّع الطلب"}
          </button>
          {error && (
            <div className="stack">
              <p className="error" role="alert">
                {error}
              </p>
              <p className="muted">
                اتأكد من رقم الطلب زي ما وصلك بالظبط. لو طلبت على واتساب،
                افتح رابط المتابعة اللي بعتناهولك، أو اطلبه مننا.
              </p>
            </div>
          )}
          {shopWhatsApp("أهلًا مطبعتي، مش لاقي رقم الطلب وعايز أتابع طلبي برقم موبايلي.") && (
            <p className="muted">
              مش لاقي رقم الطلب؟{" "}
              <WhatsAppLeadLink className="text-link"
                href={shopWhatsApp("أهلًا مطبعتي، مش لاقي رقم الطلب وعايز أتابع طلبي برقم موبايلي.")!}
                lead={{ origin: "contact", notes: "العميل مش لاقي رقم الطلب وبيتابع برقم موبايله" }}>
                كلمنا واتساب برقم موبايلك وهنوصلك بطلبك
              </WhatsAppLeadLink>
            </p>
          )}
        </form>
        {order && (
          <section className="panel stack" aria-live="polite">
            <div className="track-status-head">
              <h2 className="track-status-sentence">{proofReady(order) ? "معاينة تصميمك جاهزة" : customerStatus(order)}</h2>
              {proofReady(order)
                ? <p>حمّلها وراجعها، وبعدها وافق عليها عشان نبدأ الطباعة. <a className="text-link" href="#proof">راجع المعاينة</a></p>
                : <p className="muted">{nextStep(order)}</p>}
              <p className="order-ref">
                <span>رقم الطلب:</span> <strong dir="ltr">{order.number}</strong>{" "}
                <CopyButton value={order.number} label="نسخ رقم الطلب" />
              </p>
              {token && (
                <p className="order-ref">
                  <span>رمز التتبّع:</span> <code className="token" dir="ltr">{token}</code>{" "}
                  <CopyButton value={token} label="نسخ رمز التتبّع" />
                </p>
              )}
              {shopWhatsApp(`أهلًا مطبعتي، عايز أسأل عن طلب ${order.number} — الحالة الحالية: ${statusName(order)}.`) && (
                <WhatsAppLeadLink className="button whatsapp"
                  href={shopWhatsApp(`أهلًا مطبعتي، عايز أسأل عن طلب ${order.number} — الحالة الحالية: ${statusName(order)}.`)!}
                  lead={{ origin: "contact", orderRef: order.number, notes: `استفسار عن طلب — الحالة وقت الضغطة: ${statusName(order)}` }}>
                  اسأل عن طلبك على واتساب
                </WhatsAppLeadLink>
              )}
            </div>
            {order.status === "cancelled" ? (
              <p className="notice" role="status">
                الطلب اتلغى — لو ده مش مقصود كلمنا واتساب وهنراجع معاك.
              </p>
            ) : (
              <ol className="track-timeline" aria-label="مراحل الطلب">
                {trackStages.map((stage, index) => {
                  const current = stageIndex(order.status);
                  const entry = order.history.find((item) =>
                    stage.statuses.includes(item.status),
                  );
                  const state = index < current ? "done" : index === current ? "current" : "todo";
                  return (
                    <li key={stage.label} className={`track-stage ${state}`} aria-current={state === "current" ? "step" : undefined}>
                      <span className="track-stage-dot" aria-hidden="true">{state === "done" ? "✓" : index + 1}</span>
                      <span className="track-stage-body">
                        <b>{stage.label}</b>
                        {state === "current" && stage.currentLabel?.[order.status] && (
                          <small>{order.delivery === "pickup" && order.status === "ready" ? "جاهز، ومستنيك تستلمه" : proofReady(order) ? "المعاينة جاهزة ومستنية موافقتك" : stage.currentLabel[order.status]}</small>
                        )}
                        {entry && (
                          <small>{new Date(entry.date).toLocaleString("ar-EG-u-nu-latn")}</small>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ol>
            )}
            {order.lines.map((line, index) => (
              <p key={index}>
                {line.productName} — {line.options} · الكمية {line.quantity} ·{" "}
                <bdi>{egp(line.price)}</bdi>
              </p>
            ))}
            {Number(order.discount) > 0 && <p>الخصم: <bdi>{egpOff(order.discount)}</bdi></p>}
            {Number(order.shipping) > 0 && <p>الشحن: <bdi>{egp(order.shipping)}</bdi></p>}
            <strong>{order.reviewOnly ? "الإجمالي التقديري" : "إجمالي الطلب"}: <bdi>{egp(order.total)}</bdi></strong>
            {order.paymentStarted && !order.paymentVerified && !order.paymentReversed && (
              <p className="notice">
                عملية الدفع محتاجة مراجعة. تواصل مع المطبعة قبل أي محاولة تانية.
              </p>
            )}
            {order.payment === "whatsapp" ? (
              <p>تأكيد الطلب بيتم مع خدمة العملاء على واتساب.</p>
            ) : order.payment !== "cod" && (
              <p>
                {isStaging()
                  ? "وسيلة الدفع دي للاختبار فقط، ومش بتثبت تحصيل مبلغ حقيقي."
                  : order.paymentReversed ? "الدفع اتلغى أو المبلغ اترد. تواصل مع المطبعة قبل أي دفع جديد." : order.paymentVerified ? "تم تأكيد الدفع" : "الدفع غير مؤكد"}
              </p>
            )}
            {order.demoPayment && (
              <p role="status">
                نتيجة الدفع التجريبية: {outcomeLabels[order.demoPayment]}
              </p>
            )}
            {isStaging() && (
              <StagingPaymentSimulator
                key={order.number}
                number={order.number}
                token={token}
                demoPayment={order.demoPayment}
                onOutcome={(demoPayment) =>
                  setOrder((current) =>
                    current?.number === order.number ? { ...current, demoPayment } : current,
                  )
                }
              />
            )}
            {order.status === "design_review" &&
              (!order.proof ? (
                <p>هنعرض نسخة للمراجعة هنا قبل الطباعة.</p>
              ) : order.proof.feedback ? (
                <p>طلبت تعديل النسخة. ملاحظاتك: {order.proof.feedback}</p>
              ) : (
                <>
                  <button
                    id="proof"
                    disabled={busy}
                    className="button secondary"
                    onClick={() => respond("download")}
                  >
                    تحميل نسخة المراجعة
                  </button>
                  {reviewed !== order.proof.id && <small className="muted">حمّل نسخة المراجعة الأول، وبعدها زرار الموافقة هيتفعّل.</small>}
                  {order.lines.length > 1 && (
                    <p className="notice">الموافقة بتشمل كل بنود الطلب ({order.lines.length}). راجع كل التصميمات في الملف، ولو فيه تصميم ناقص أو محتاج تعديل، اطلب تعديل قبل الموافقة.</p>
                  )}
                  {!order.reviewOnly && <button
                    disabled={busy || reviewed !== order.proof.id}
                    className="button"
                    onClick={() => respond("approve")}
                  >
                    {order.lines.length > 1 ? "راجعت كل البنود وأوافق على طباعتها" : "راجعت النسخة وأوافق على طباعتها"}
                  </button>}
                  {order.reviewOnly && <p className="notice">الطلب للمراجعة بس. حمّل النسخة أو اطلب تعديل، والتأكيد على واتساب.</p>}
                  <label className="field">
                    ملاحظات للمطبعة
                    <textarea
                      maxLength={500}
                      value={feedback}
                      onChange={(e) => setFeedback(e.target.value)}
                    />
                  </label>
                  <button
                    disabled={busy || !feedback.trim()}
                    className="button secondary"
                    onClick={() => respond("revise")}
                  >
                    طلب تعديل
                  </button>
                </>
              ))}
            {catalog.requestsOpen && !order.typedPrice && <button
              disabled={busy}
              className="button secondary"
              onClick={() => respond("reorder")}
            >
              {isPrelaunch() ? "أضف نفس الملفات للسلة لمراجعة تقدير جديد" : "أعد الطلب بنفس الملفات بالسعر الحالي"}
            </button>}
          </section>
        )}
        {!hideForms && <RecentOrders />}
        <section className="stack track-quotes" id="quotes">
          <h2 hidden={hideForms}>عندك عرض سعر؟ تابعه من هنا</h2>
          <p className="muted" hidden={hideForms}>ده مكان عروض الأسعار بس، برقم العرض اللي بيبدأ بـ Q. أرقام الطلبات بتتابع من فوق.</p>
          {!hideForms && !!history?.quotes.length && (
            <div>
              {history.quotes.map((q) => (
                <button
                  key={q.number}
                  className="history-row"
                  disabled={busy}
                  onClick={() => {
                    setQNumber(q.number);
                    setQToken("");
                    void reviewQuote(undefined, q.number, "");
                  }}
                >
                  <bdi>{q.number}</bdi> · {quoteLabels[q.status]}
                </button>
              ))}
            </div>
          )}
          <form
            className="panel stack"
            hidden={hideForms}
            onSubmit={(e) => {
              e.preventDefault();
              void reviewQuote();
            }}
          >
            <label>
              رقم عرض السعر
              <input
                ref={quoteInput}
                name="quoteNumber"
                dir="ltr"
                required
                maxLength={32}
                disabled={busy}
                value={qNumber}
                placeholder="Q-A1B2C3D4E5F6"
                autoComplete="off"
                onChange={(e) => {
                  setQNumber(tidyNumber(e.target.value));
                  setQuote(undefined);
                }}
              />
            </label>
            {showQuoteToken ? (
              <label>
                رمز العرض
                <input
                  name="quoteToken"
                  type="password"
                  autoComplete="off"
                  dir="ltr"
                  maxLength={64}
                  disabled={busy}
                  value={qToken}
                  onChange={(e) => {
                    setQToken(e.target.value.trim());
                    setQuote(undefined);
                  }}
                />
                <small>الرمز ظهر لك بعد إرسال طلب التسعير، وبيحمي عرضك لما تفتحه من جهاز تاني.</small>
              </label>
            ) : (
              <button
                type="button"
                className="text-link track-token-toggle"
                onClick={() => setShowQuoteToken(true)}
              >
                بتتابع من جهاز تاني؟ اكتب رمز العرض
              </button>
            )}
            <button className="button" disabled={busy}>
              {busy ? "جاري البحث…" : "راجع عرض السعر"}
            </button>
            {qError && !quote && (
              <p role="alert" className="error">
                {qError}
              </p>
            )}
          </form>
          {quote && (
            <article className="panel stack brief" aria-live="polite">
              {qError && <p role="alert" className="error">{qError}</p>}
              <QuoteSummary quote={quote} />
              {quote.status === "offered" && dayPassed(quote.offer?.validUntil) && (
                <p className="notice">مدة العرض انتهت. كلّمنا على واتساب وهنبعتلك عرض محدّث.</p>
              )}
              {quote.status === "offered" && !dayPassed(quote.offer?.validUntil) && (
                <>
                  <p>
                    {catalog.requestsOpen
                      ? "الموافقة بتبلغ الفريق بقرارك. هنأكد معاك التنفيذ على واتساب."
                      : "استقبال الطلبات متوقف مؤقتًا. تقدر تسجّل موافقتك المبدئية، والتأكيد النهائي هيتم على واتساب لما الاستقبال يرجع."}
                  </p>
                  <div className="row">
                    <button
                      className="button"
                      disabled={busy}
                      onClick={() => reviewQuote("accepted")}
                    >
                      أوافق على العرض
                    </button>
                    <button
                      className="button secondary"
                      disabled={busy}
                      onClick={() => reviewQuote("declined")}
                    >
                      رفض العرض
                    </button>
                  </div>
                </>
              )}
              {quote.status === "accepted" && (
                <p>وصلت موافقتك للفريق. تأكيد التنفيذ بيتم مع خدمة العملاء على واتساب.</p>
              )}
              {quote.status === "accepted" && quote.orderNumber && authorizedQuote?.number === quote.number && <button className="button secondary" disabled={busy} onClick={async () => {
                // Bind the capability to this authorized result, never to later form edits.
                const access = { orderNumber: quote.orderNumber!, sourceQuote: { ...authorizedQuote } };
                setBusy(true); setError(""); setOrder(undefined); setQuoteAccess(undefined);
                try {
                  const result = await api<Tracked>("tracking", { number: access.orderNumber, token: "", sourceQuote: access.sourceQuote });
                  setNumber(result.number); setToken(""); setReviewed(""); setFeedback("");
                  setQuoteAccess(access); showOrder(result);
                } catch (error) { setError((error as Error).message); }
                finally { setBusy(false); }
              }}>متابعة الطلب المرتبط <bdi>{quote.orderNumber}</bdi></button>}
              {isStaging() ? (
                <StagingMessage channel="whatsapp" />
              ) : catalog.settings.whatsapp ? (
                <a
                  href={quoteMessage(quote, catalog.settings.whatsapp)}
                  className="text-link"
                  target="_blank"
                  rel="noreferrer"
                >
                  متابعة العرض على واتساب
                </a>
              ) : null}
            </article>
          )}
          {hideForms && <button type="button" className="text-link track-token-toggle" onClick={() => setLinked(false)}>عندك رقم تاني تتابعه؟</button>}
          {catalog.requestsOpen && !hideForms && <Link href="/quote" className="text-link">
            طلب عرض سعر جديد
          </Link>}
        </section>
      </div>
    </StoreFrame>
  );
}

const trackStages: {
  label: string;
  statuses: OrderStatus[];
  currentLabel?: Partial<Record<OrderStatus, string>>;
}[] = [
  { label: "استلمنا طلبك", statuses: ["new"] },
  {
    label: "مراجعة التصميم والمعاينة",
    statuses: ["design_review"],
    currentLabel: { design_review: "المعاينة هتظهر هنا لمراجعتك قبل الطباعة" },
  },
  { label: "اعتماد المعاينة", statuses: ["approved"] },
  { label: "الطباعة", statuses: ["production"] },
  {
    label: "التسليم",
    statuses: ["ready", "shipped", "delivered"],
    currentLabel: {
      ready: "جاهز للتسليم",
      shipped: "خرج للعنوان بتاعك",
      delivered: "تم التسليم",
    },
  },
];
function stageIndex(status: OrderStatus): number {
  const index = trackStages.findIndex((stage) => stage.statuses.includes(status));
  return index < 0 ? 0 : index;
}

/** The shop sent a proof and waits for this customer. */
const proofReady = (order: Tracked) => order.status === "design_review" && !!order.proof && !order.proof.feedback;
const nextStep = (order: Pick<Tracked, "status" | "delivery" | "typedPrice">) =>
  order.delivery === "pickup" && order.status === "ready" ? "الطباعة خلصت. كلّمنا على واتساب قبل ما تيجي تستلمه."
  : order.typedPrice && order.status === "delivered" ? "تم التسليم. شكرًا إنك طبعت معانا."
  : nextSteps[order.status];
const nextSteps: Record<OrderStatus, string> = {
  new: "استلمنا الطلب. الخطوة الجاية مراجعة التصميم.",
  design_review: "راجع المعاينة هنا لما تكون جاهزة.",
  approved: "النسخة معتمدة. هنأكد معاك التنفيذ على واتساب.",
  production: "الطباعة بدأت. تابع الحالة هنا لحد ما تجهز.",
  ready: "الطباعة خلصت. هنكلمك قبل ما الطلب يخرج.",
  shipped: "الطلب في الطريق ليك.",
  delivered: "تم التسليم. تقدر تعيد الطلب بالأسعار الحالية.",
  cancelled: "الطلب اتلغى. لو محتاج مساعدة تواصل مع خدمة العملاء على واتساب.",
};
