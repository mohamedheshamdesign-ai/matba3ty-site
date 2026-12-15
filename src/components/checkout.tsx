"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Trash2, ArrowUpLeft, Check } from "lucide-react";
import type { PublicCatalog } from "@/lib/pricing";
import { statusLabels } from "@/lib/schema";
import type { OrderStatus } from "@/lib/schema";
import { isStaging, outcomeLabels, type DemoOutcome } from "@/lib/staging";
import { StoreFrame, readCart, saveCart, type CartItem } from "./store";
import {
  api,
  egp,
  uploadFile,
  normalizePhone,
  UnconfirmedResponse,
} from "@/lib/client";
import {
  QuoteSummary,
  quoteMessage,
  quoteLabels,
  type Quote,
} from "./quote-summary";
import { StagingPaymentSimulator } from "./staging-controls";
import { StagingMessage } from "./staging-message";

interface Totals {
  reviewId: string;
  lines: { price: string; productName: string; options: string }[];
  subtotal: string;
  shipping: string;
  shippingName: string;
  transferInstructions?: string;
  shippingId: string;
  discount: string;
  total: string;
}
interface Confirmation {
  number: string;
  total: string;
  token?: string;
}
// One client-side navigation only. Never put the private tracking code in a URL.
let trackingHandoff = "";
function PayButton({ number, token }: { number: string; token?: string }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  if (error)
    return (
      <p role="alert" className="error">
        {error} راجع حالة الدفع في تتبّع الطلب قبل أي محاولة تانية.
      </p>
    );
  return (
    <button
      className="button"
      disabled={pending}
      onClick={async () => {
        setPending(true);
        try {
          const result = await api<{ url: string }>("paymob", { number, token });
          if (!result?.url) throw new UnconfirmedResponse();
          window.location.href = result.url;
        } catch (e) {
          setError((e as Error).message || "تعذّر تأكيد بدء الدفع.");
        }
      }}
    >
      الدفع عبر باي موب
    </button>
  );
}
export function Checkout({
  catalog,
  paymob,
}: {
  catalog: PublicCatalog;
  paymob: boolean;
}) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [customer, setCustomer] = useState({
    name: "",
    phone: "",
    email: "",
    address: "",
  });
  const [shippingId, setShipping] = useState(catalog.shipping[0]?.id || "");
  const [payment, setPayment] = useState("cod");
  const [receiptId, setReceipt] = useState<string>();
  const reviewVersion = useRef(0);
  const [progress, setProgress] = useState(0);
  const [discountCode, setDiscount] = useState("");
  const [totals, setTotals] = useState<Totals>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState<Confirmation>();
  const [changedDuringConfirmation, setChangedDuringConfirmation] =
    useState(false);
  const hasConflicts = items.some((item) => item.confirmedIn);
  const [pending, setPending] = useState<{
    submission: ReturnType<typeof payload> & { expectedTotal: string };
    items: CartItem[];
  }>();
  const [notFound, setNotFound] = useState(false);
  const [previousSubmission, setPreviousSubmission] = useState<typeof pending>();
  const [lookupError, setLookupError] = useState("");
  const [storageWarning, setStorageWarning] = useState("");
  const [repricing, setRepricing] = useState("");
  const [quantityError, setQuantityError] = useState<{
    key: string;
    message: string;
  }>();
  const [idempotencyKey, setIdempotency] = useState("");
  useEffect(() => {
    const load = () => {
      const cart = readCart();
      setItems(cart);
      setLoaded(true);
      setIdempotency(cart[0]?.key || crypto.randomUUID());
    };
    const timer = window.setTimeout(load, 0);
    function changed(event: StorageEvent) {
      if (event.key !== "mt_cart" && event.key !== null) return;
      load();
      setTotals(undefined);
      reviewVersion.current++;
      setReceipt(undefined);
      setError("السلة اتغيّرت في صفحة تانية. راجع البنود والإجمالي من جديد.");
    }
    window.addEventListener("storage", changed);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("storage", changed);
    };
  }, []);
  function invalidate() {
    reviewVersion.current++;
    setTotals(undefined);
    setReceipt(undefined);
    setError("");
  }
  async function changeQuantity(item: CartItem, quantity: number) {
    if (busy || pending || item.packId || quantity === item.quantity) return;
    invalidate();
    setBusy(true);
    setRepricing(item.key);
    setQuantityError(undefined);
    try {
      const { price, options } = await api<Pick<CartItem, "price" | "options">>(
        "quote",
        {
          productId: item.productId,
          sizeId: item.sizeId,
          paperId: item.paperId,
          sides: item.sides,
          finishingIds: item.finishingIds,
          ink: item.ink,
          turnaround: item.turnaround,
          quantity,
        },
      );
      if (JSON.stringify(items) !== JSON.stringify(readCart()))
        throw new Error("السلة اتغيّرت. راجع البنود الأول.");
      const next = items.map((line) =>
        line === item ? { ...line, quantity, price, options } : line,
      );
      saveCart(next);
      setItems(next);
    } catch {
      setQuantityError({
        key: item.key,
        message: "تعذّر تحديث السعر. راجع الكمية وحاول تاني.",
      });
    } finally {
      setBusy(false);
      setRepricing("");
    }
  }
  function payload() {
    return {
      lines: items.map(
        ({
          productId,
          packId,
          ink,
          turnaround,
          sizeId,
          paperId,
          sides,
          finishingIds,
          quantity,
          uploadId,
          artworkNote,
        }) => ({
          artworkNote,
          productId,
          packId,
          ink,
          turnaround,
          sizeId,
          paperId,
          sides,
          finishingIds,
          quantity,
          uploadId,
        }),
      ),
      customer,
      shippingId,
      payment,
      receiptId: payment === "transfer" ? receiptId : undefined,
      discountCode,
      idempotencyKey,
    };
  }
  async function receipt(file?: File) {
    if (!file) return;
    const version = reviewVersion.current;
    setBusy(true);
    try {
      setError("");
      setReceipt(undefined);
      setProgress(0);
      const result = await uploadFile(file, "receipt", setProgress);
      if (reviewVersion.current === version) setReceipt(result.id);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function confirmed(result: Confirmation, originalItems: CartItem[]) {
    setConfirmation(result);
    setPending(undefined);
    const submitted = new Map(originalItems.map((item) => [item.key, item]));
    const remaining = readCart().flatMap((item) => {
      const original = submitted.get(item.key);
      if (!original) return [item];
      if (JSON.stringify(original) === JSON.stringify(item)) return [];
      return [{ ...item, confirmedIn: result.number }];
    });
    setChangedDuringConfirmation(
      remaining.some((item) => item.confirmedIn === result.number),
    );
    try {
      saveCart(remaining);
    } catch {
      setStorageWarning("الطلب اتأكد لكن تعذّر تحديث السلة. راجع التتبّع قبل أي طلب جديد.");
    }
    try {
      localStorage.setItem("mt_last_order", JSON.stringify({ number: result.number }));
    } catch {
      setStorageWarning((message) => message || "احتفظ بالرقم الظاهر هنا. تعذّر حفظه على الجهاز.");
    }
  }
  async function recover(event: React.FormEvent) {
    event.preventDefault();
    if (!pending || busy) return;
    setBusy(true);
    setLookupError("");
    setNotFound(false);
    try {
      const response = await api<{ confirmation: Confirmation | null }>(
        "orders/recover", pending.submission,
      );
      if (response?.confirmation === null) {
        setNotFound(true);
        return;
      }
      const saved = response?.confirmation;
      if (!saved?.number || saved.total !== pending.submission.expectedTotal)
        throw new UnconfirmedResponse();
      confirmed(saved, pending.items);
      setPayment(pending.submission.payment);
    } catch (error) {
      setLookupError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || hasConflicts || pending) return;
    setBusy(true);
    setError("");
    try {
      if (JSON.stringify(items) !== JSON.stringify(readCart()))
        throw new Error("حدّث الصفحة وراجع آخر تغييرات في السلة.");
      if (!totals) {
        const preview = await api<Totals>("orders/preview", {
          ...payload(),
          reviewBeforeTransfer: true,
        });
        if (JSON.stringify(items) === JSON.stringify(readCart()))
          setTotals(preview);
      } else {
        const submission = { ...payload(), expectedTotal: totals.total, reviewId: totals.reviewId };
        try {
          const result = await api<Confirmation>("orders", submission);
          if (!result?.number || result.total !== submission.expectedTotal)
            throw new UnconfirmedResponse();
          confirmed(result, items);
        } catch (error) {
          if (error instanceof UnconfirmedResponse) {
            setPending({ submission, items });
            setLookupError(error.message);
            setNotFound(false);
          }
          throw error;
        }
      }
    } catch (error) {
      setError(receiptId ? `${(error as Error).message} لو حوّلت المبلغ، تواصل مع المطبعة لمراجعة الإيصال قبل أي تحويل جديد.` : (error as Error).message);
      setReceipt(undefined);
      setTotals(undefined);
    } finally {
      setBusy(false);
    }
  }
  if (confirmation)
    return (
      <StoreFrame catalog={catalog}>
        <div className="confirmation panel stack">
          <span className="confirmation-icon">
            <Check />
          </span>
          <h1 className="page-title">طلبك وصلنا!</h1>
          <p>هنراجع التصميم والمواصفات قبل الطباعة.</p>
          <strong dir="ltr">{confirmation.number}</strong>
          {storageWarning && <p className="notice" role="status">{storageWarning}</p>}
          {changedDuringConfirmation && (
            <p className="notice" role="alert">
              فيه تعديل في السلة بعد الإرسال. التعديل مش ضمن الطلب المؤكد. راجع
              الطلب قبل ما تطلب تاني.
            </p>
          )}
          <p className="price">{egp(confirmation.total)}</p>
          {payment === "paymob" && paymob && !isStaging() && confirmation.token && (
            <PayButton {...confirmation} />
          )}
          {isStaging() && (
            <StagingPaymentSimulator
              number={confirmation.number}
              token={confirmation.token}
            />
          )}
          <p>
            {confirmation.token
              ? "احتفظ برقم الطلب ورمز التتبّع. الرمز خاص بيك."
              : "احتفظ برقم الطلب. تقدر تتابعه من نفس المتصفح."}
          </p>
          {confirmation.token && (
            <code className="token" dir="ltr">
              {confirmation.token}
            </code>
          )}
          <Link className="button" href="/track" onNavigate={() => { trackingHandoff = confirmation.number; }}>
            تابع طلبك <ArrowUpLeft />
          </Link>
        </div>
      </StoreFrame>
    );
  if (pending)
    return (
      <StoreFrame catalog={catalog}>
        <form className="panel stack order-summary recovery" onSubmit={recover}>
          <h1 className="page-title">التأكيد لسه ما وصلش</h1>
          <p role="alert">{notFound ? "لسه مفيش تأكيد مسجّل. تحقّق تاني أو راجع التتبّع قبل إعادة الإرسال أو الدفع." : lookupError || "بنتحقّق من الطلب الأصلي…"}</p>
          {JSON.stringify(items) !== JSON.stringify(pending.items) && (
            <p className="notice">السلة اتغيّرت في صفحة تانية. هنراجع الطلب الأصلي بس، من غير التعديلات الجديدة.</p>
          )}
          {pending.items.map((item) => (
            <div key={item.key} className="row between cart-item">
              <bdi>{item.name}</bdi><span>الكمية {item.quantity}</span>
            </div>
          ))}
          <div className="row between"><span>الإجمالي وقت الإرسال</span><bdi>{egp(pending.submission.expectedTotal)}</bdi></div>
          <button className="button" type="submit" disabled={busy}>تحقّق من استلام الطلب</button>
          <small>التحقّق مش هيعمل طلب جديد أو يخصم أي مبلغ. سيب الصفحة مفتوحة لحد ما تتأكد.</small>
          <Link className="text-link" href="/track" target="_blank" rel="noopener">راجع آخر طلباتك في صفحة جديدة</Link>
          {notFound && <button className="button secondary" type="button" disabled={busy} onClick={() => {
            setPreviousSubmission(pending);
            invalidate();
            setPending(undefined);
            setError("راجع الطلبات السابقة قبل ما تأكّد أو تدفع تاني.");
          }}>ارجع لمراجعة السلة</button>}
        </form>
      </StoreFrame>
    );
  return (
    <StoreFrame catalog={catalog}>
      <h1 className="page-title">سلة المشتريات</h1>
      {isStaging() && (
        <p className="notice">
          مسار الطلب ده للاختبار فقط. الأسعار والإجمالي من مراجعة الخادم، ومفيش
          دفع أو تحصيل حقيقي في البيئة التجريبية.
        </p>
      )}
      {previousSubmission && <button type="button" className="text-link" disabled={busy} onClick={() => {
        invalidate();
        setPending(previousSubmission);
        setNotFound(false);
        setLookupError("تحقّق من استلام الطلب الأصلي قبل أي إرسال جديد.");
      }}>راجع تأكيد الطلب الأصلي</button>}
      {!loaded ? (
        <p>بنجهّز السلة…</p>
      ) : !items.length ? (
        <div className="panel stack">
          <p>لسه مفيش مطبوعات في السلة.</p>
          <Link className="button" href="/#products">
            اختار مطبوعاتك
          </Link>
        </div>
      ) : !catalog.checkoutOpen || !catalog.shipping.length ? (
        <div className="panel stack">
          <p>
            الطلب المباشر متوقف مؤقتًا. احتفظنا بالسلة. تقدر تبعت مواصفاتك
            للتسعير.
          </p>
          <Link className="button" href="/quote">
            طلب عرض سعر
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className="grid checkout-grid">
          <fieldset className="stack" disabled={busy}>
            <section className="panel stack">
              <div className="row between"><h2>مطبوعاتك</h2>
                <a className="text-link" href={totals ? '#review-total' : '#delivery'}>{totals ? 'عرض الإجمالي' : 'كمّل بيانات التوصيل'}</a>
              </div>
              {items.map((item, index) => {
                const product = catalog.products.find(
                  (p) => p.id === item.productId,
                );
                const editable =
                  product &&
                  !item.confirmedIn &&
                  !product.listed &&
                  !item.packId &&
                  product.quantities.length > 1 &&
                  product.quantities.includes(item.quantity);
                return (
                  <article className="cart-item" key={item.key}>
                    <div>
                      <h3>{totals?.lines[index]?.productName ?? item.name}</h3>
                      <p>
                        {totals?.lines[index]?.options ?? item.options}
                        {!editable &&
                          (item.packId
                            ? " · باقة واحدة"
                            : ` · ${item.quantity} قطعة`)}
                      </p>
                      {editable && (
                        <label className="cart-quantity">
                          الكمية
                          <select
                            aria-label={`كمية ${item.name}، البند ${index + 1}`}
                            disabled={
                              payment === "transfer" && !!totals
                            }
                            value={item.quantity}
                            onChange={(event) =>
                              changeQuantity(item, Number(event.target.value))
                            }
                          >
                            {product.quantities.map((value) => (
                              <option key={value} value={value}>
                                {value} قطعة
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      {repricing === item.key && (
                        <p role="status">جاري تحديث السعر…</p>
                      )}
                      {quantityError?.key === item.key && (
                        <p role="alert" className="error">
                          {quantityError.message}
                        </p>
                      )}
                      <small className="muted">
                        <bdi>{item.fileName}</bdi>
                      </small>
                      {item.artworkNote && <p>{item.artworkNote}</p>}
                      {item.confirmedIn && (
                        <p role="alert" className="notice">
                          الكمية دي اتغيّرت أثناء تأكيد طلب{" "}
                          <bdi>{item.confirmedIn}</bdi>. التعديل مش ضمن الطلب.{" "}
                          <Link className="text-link" href="/track">
                            راجع الطلب
                          </Link>{" "}
                          واحذف البند ده عشان تكمّل.
                        </p>
                      )}
                    </div>
                    <div>
                      <strong aria-live="polite">
                        {egp(totals?.lines[index]?.price ?? item.price)}
                      </strong>
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`إزالة ${item.name}`}
                        onClick={() => {
                          const next = items.filter(
                            (value) => value.key !== item.key,
                          );
                          try { saveCart(next); } catch {
                            setError("تعذّر تحديث السلة. راجع مساحة التخزين وحاول تاني.");
                            return;
                          }
                          setItems(next);
                          invalidate();
                          setIdempotency(next[0]?.key || crypto.randomUUID());
                        }}
                      >
                        <Trash2 size={18} />
                      </button>
                    </div>
                  </article>
                );
              })}
              <small className="muted">
                {totals
                  ? "راجع المبالغ المحدثة قبل تأكيد الطلب."
                  : "هنراجع الأسعار الحالية قبل التأكيد."}{" "}
                الحد الأدنى للمطبوعات {egp(catalog.settings.minimumOrder)}
              </small>
              <Link className="text-link" href="/#products">
                إضافة مطبوعات تانية
              </Link>
              <Link className="text-link" href="/quote">محتاج مواصفات مختلفة؟ اطلب عرض سعر منفصل</Link>
            </section>
            <section className="panel stack">
              <h2 id="delivery" tabIndex={-1}>نوصل لك فين؟</h2>
              <div className="grid two">
                {(
                  [
                    ["name", "الاسم بالكامل", "text"],
                    ["phone", "رقم الموبايل", "tel"],
                    ["email", "البريد الإلكتروني (اختياري)", "email"],
                  ] as const
                ).map(([key, label, type]) => (
                  <label className="field" key={key}>
                    {label}
                    <input
                      name={key}
                      type={type}
                      pattern={key === "phone" ? "01[0125][0-9]{8}" : undefined}
                      title={
                        key === "phone"
                          ? "رقم موبايل مصري من ١١ رقم"
                          : undefined
                      }
                      dir={key === "name" ? "auto" : "ltr"}
                      required={key !== "email"}
                      autoComplete={
                        key === "name"
                          ? "name"
                          : key === "phone"
                            ? "tel"
                            : "email"
                      }
                      value={customer[key]}
                      onChange={(event) => {
                        setCustomer({
                          ...customer,
                          [key]:
                            key === "phone"
                              ? normalizePhone(event.target.value)
                              : event.target.value,
                        });
                        invalidate();
                      }}
                    />
                  </label>
                ))}
                <label className="field">
                  المحافظة
                  <select
                    value={shippingId}
                    onChange={(event) => {
                      setShipping(event.target.value);
                      invalidate();
                    }}
                  >
                    {catalog.shipping.map((item) => (
                      <option value={item.id} key={item.id}>
                        {totals?.shippingId === item.id ? `${totals.shippingName} — ${egp(totals.shipping)}` : `${item.name} — ${egp(item.fee)}`}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="field">
                العنوان بالتفصيل
                <textarea
                  required
                  minLength={10}
                  name="address"
                  autoComplete="street-address"
                  value={customer.address}
                  onChange={(event) => {
                    setCustomer({ ...customer, address: event.target.value });
                    invalidate();
                  }}
                />
              </label>
            </section>
            <section className="panel stack">
              <h2>طريقة الدفع</h2>
              {paymob && !isStaging() && (
                <label>
                  <input
                    type="radio"
                    name="payment"
                    checked={payment === "paymob"}
                    onChange={() => {
                      setPayment("paymob");
                      invalidate();
                    }}
                  />{" "}
                  دفع إلكتروني عبر باي موب
                </label>
              )}
              <label>
                <input
                  type="radio"
                  name="payment"
                  checked={payment === "cod"}
                  onChange={() => {
                    setPayment("cod");
                    invalidate();
                  }}
                />{" "}
                  الدفع عند الاستلام{isStaging() ? " — اختبار فقط" : ""}
              </label>
              {catalog.settings.transferEnabled && (
                <>
                  <label>
                    <input
                      type="radio"
                      name="payment"
                      checked={payment === "transfer"}
                      onChange={() => {
                        setPayment("transfer");
                        invalidate();
                      }}
                    />{" "}
                    تحويل يدوي
                  </label>
                  {payment === "transfer" && totals && (
                    <>
                      <p className="notice whitespace">
                        <strong>{egp(totals.total)}</strong>
                        <br />
                        {totals.transferInstructions}
                      </p>
                      <label className="field">
                        إيصال التحويل
                        <input
                          type="file"
                          accept=".pdf,.png,.jpg,.jpeg"
                          disabled={busy}
                          onChange={(event) => {
                            receipt(event.target.files?.[0]);
                            event.target.value = "";
                          }}
                        />
                        {busy && !receiptId && (
                          <progress value={progress} max={100} />
                        )}
                        {receiptId && <small>تم رفع الإيصال</small>}
                      </label>
                    </>
                  )}
                </>
              )}
            </section>
          </fieldset>
          <aside id="review-total" tabIndex={-1} className="panel stack order-summary">
            <h2>ملخص الطلب</h2>
            <label className="field">
              كود الخصم (اختياري)
              <input
                value={discountCode}
                disabled={busy}
                maxLength={30}
                onChange={(event) => {
                  setDiscount(event.target.value);
                  invalidate();
                }}
              />
            </label>
            {totals ? (
              <>
                {totals.lines.map((line, index) => <small key={items[index].key} className="review-spec">
                  <bdi>{line.productName}</bdi> · {items[index].quantity} قطعة · {line.options}
                  <br />التصميم: <bdi className="[overflow-wrap:anywhere]">{items[index].fileName}</bdi>
                </small>)}
                <div className="row between">
                  <span>المطبوعات</span>
                  <b>{egp(totals.subtotal)}</b>
                </div>
                <div className="row between">
                  <span>الشحن · {totals.shippingName}</span>
                  <b>{egp(totals.shipping)}</b>
                </div>
                <div className="row between">
                  <span>الخصم</span>
                  <b>{egp(totals.discount)}</b>
                </div>
                <div className="row between total">
                  <span>الإجمالي</span>
                  <strong>{egp(totals.total)}</strong>
                </div>
              </>
            ) : (
              <p className="muted">كمّل بياناتك وراجع الإجمالي قبل التأكيد.</p>
            )}
            {error && (
              <p role="alert" className="error">
                {error}{" "}
                <Link className="text-link" href="/track">
                  راجع آخر طلباتك
                </Link>
              </p>
            )}
            {totals && payment === "transfer" && !receiptId && (
              <p role="status">ارفع إيصال التحويل بعد مراجعة المبلغ.</p>
            )}
            <button
              disabled={
                hasConflicts ||
                busy ||
                Boolean(totals && payment === "transfer" && !receiptId)
              }
              className="button"
              type="submit"
            >
              {busy
                ? "لحظة…"
                : totals
                    ? "تأكيد الطلب"
                    : "راجع الإجمالي"}
            </button>
            <small>
              بتأكيدك، بتوافق على{" "}
              <Link className="text-link" href="/policies">
                سياسة الطلبات
              </Link>
              . مش بنبدأ الطباعة غير بعد مراجعة الملف.
            </small>
          </aside>
        </form>
      )}
    </StoreFrame>
  );
}
interface Tracked {
  payment: string;
  paymentVerified: boolean;
  paymentStarted?: boolean;
  paymentReversed?: boolean;
  demoPayment?: DemoOutcome;
  proof?: { id: string; feedback?: string; approvedAt?: string };
  number: string;
  status: OrderStatus;
  history: { status: OrderStatus; date: string }[];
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
  const router = useRouter();
  const [number, setNumber] = useState("");
  const [token, setToken] = useState("");
  const [order, setOrder] = useState<Tracked>();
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
    orders: { number: string; status: OrderStatus }[];
    quotes: { number: string; status: Quote["status"] }[];
  }>();
  const [quote, setQuote] = useState<Quote>();
  const [qNumber, setQNumber] = useState("");
  const [qToken, setQToken] = useState("");
  const [qError, setQError] = useState("");
  async function reviewQuote(
    decision?: "accepted" | "declined",
    reference = qNumber,
    code = qToken,
  ) {
    setBusy(true);
    setQError("");
    if (!decision) setQuote(undefined);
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
      setQError((err as Error).message);
      setQuote(undefined);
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
      action,
      proofId: order.proof?.id,
      feedback,
    };
    setBusy(true);
    setError("");
    try {
      if (action === "reorder") {
        if (readCart().length + order.lines.length > 20)
          throw new Error("السلة تسع ٢٠ منتج. راجع السلة الأول.");
        const { items } = await api<{ items: CartItem[] }>(
          "tracking",
          data,
          "PATCH",
        );
        const all = [...readCart(), ...items];
        if (all.length > 20)
          throw new Error("السلة تسع ٢٠ منتج. راجع السلة الأول.");
        saveCart(all);
        router.push("/cart");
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
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const requested = trackingHandoff;
      trackingHandoff = "";
      if (requested) setNumber(requested);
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
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <StoreFrame catalog={catalog}>
      <div className="tracking-wrap stack">
        <div>
          <div className="eyebrow">معاك خطوة بخطوة</div>
          <h1 className="page-title">طلبك وصل لفين؟</h1>
          <a className="text-link" href="#quotes">
            متابعة عروض الأسعار
          </a>
          <p className="muted">
            اكتب رقم الطلب ورمز التتبّع اللي ظهر لك بعد التأكيد.
          </p>
        </div>
        {!!history?.orders.length && (
          <details>
            <summary>آخر الطلبات على المتصفح ده</summary>
            {history.orders.map((o) => (
              <button
                className="history-row"
                key={o.number}
                disabled={busy}
                onClick={() => {
                  setError("");
                  setNumber(o.number);
                  setToken("");
                  setOrder(undefined);
                  setFeedback("");
                  setReviewed("");
                }}
              >
                <bdi>{o.number}</bdi> ·{" "}
                {statusLabels[latestStatuses[o.number] ?? o.status]}
              </button>
            ))}
          </details>
        )}
        <form
          className="panel stack"
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy(true);
            setError("");
            setOrder(undefined);
            try {
              showOrder(await api<Tracked>("tracking", { number, token }));
            } catch (error) {
              setError((error as Error).message);
              setOrder(undefined);
            } finally {
              setBusy(false);
            }
          }}
        >
          <label className="field">
            رقم الطلب
            <input
              required
              dir="ltr"
              value={number}
              disabled={busy}
              maxLength={40}
              onChange={(event) => {
                setOrder(undefined);
                setNumber(event.target.value.trim().toUpperCase());
                setFeedback("");
                setReviewed("");
              }}
            />
          </label>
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
                setToken(event.target.value);
              }}
            />
            <small>تقدر تسيبه فاضي لو بتتابع من نفس المتصفح.</small>
          </label>
          <button disabled={busy} className="button">
            تتبّع الطلب
          </button>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </form>
        {order && (
          <section className="panel stack" aria-live="polite">
            <div className="row between">
              <strong dir="ltr">{order.number}</strong>
              <span className="badge">{statusLabels[order.status]}</span>
            </div>
            <ol className="timeline">
              {order.history.map((entry, index) => (
                <li key={index}>
                  <b>{statusLabels[entry.status]}</b>
                  <small>{new Date(entry.date).toLocaleString("ar-EG")}</small>
                </li>
              ))}
            </ol>
            {order.lines.map((line, index) => (
              <p key={index}>
                {line.productName} — {line.options} · الكمية {line.quantity} ·{" "}
                {egp(line.price)}
              </p>
            ))}
            <strong>إجمالي الطلب: {egp(order.total)}</strong>
            <p className="muted">{nextStep[order.status]}</p>
            {order.paymentStarted && !order.paymentVerified && !order.paymentReversed && (
              <p className="notice">
                عملية الدفع محتاجة مراجعة. تواصل مع المطبعة قبل أي محاولة تانية.
              </p>
            )}
            {order.payment !== "cod" && (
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
            {order.payment === "paymob" &&
              !isStaging() &&
              !order.paymentVerified &&
              !order.paymentReversed &&
              !order.paymentStarted &&
              order.status !== "cancelled" && (
                <PayButton number={order.number} token={token} />
              )}
            {order.status === "design_review" &&
              (!order.proof ? (
                <p>هنعرض نسخة للمراجعة هنا قبل الطباعة.</p>
              ) : order.proof.feedback ? (
                <p>طلبت تعديل النسخة. ملاحظاتك: {order.proof.feedback}</p>
              ) : (
                <>
                  <button
                    disabled={busy}
                    className="button secondary"
                    onClick={() => respond("download")}
                  >
                    تحميل نسخة المراجعة
                  </button>
                  <button
                    disabled={busy || reviewed !== order.proof.id}
                    className="button"
                    onClick={() => respond("approve")}
                  >
                    راجعت النسخة وأوافق على طباعتها
                  </button>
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
            <button
              disabled={busy}
              className="button secondary"
              onClick={() => respond("reorder")}
            >
              أعد الطلب بنفس الملفات بالسعر الحالي
            </button>
          </section>
        )}
        <section className="stack" id="quotes">
          <h2>عروض الأسعار</h2>
          {!!history?.quotes.length && (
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
            onSubmit={(e) => {
              e.preventDefault();
              void reviewQuote();
            }}
          >
            <label>
              رقم عرض السعر
              <input
                name="quoteNumber"
                dir="ltr"
                required
                maxLength={32}
                disabled={busy}
                value={qNumber}
                onChange={(e) => {
                  setQNumber(e.target.value);
                  setQuote(undefined);
                }}
              />
            </label>
            <label>
              رمز العرض لو بتستخدم جهاز تاني
              <input
                name="quoteToken"
                type="password"
                autoComplete="off"
                dir="ltr"
                maxLength={64}
                disabled={busy}
                value={qToken}
                onChange={(e) => {
                  setQToken(e.target.value);
                  setQuote(undefined);
                }}
              />
            </label>
            <button className="button" disabled={busy}>
              عرض التفاصيل
            </button>
            {qError && (
              <p role="alert" className="error">
                {qError}
              </p>
            )}
          </form>
          {quote && (
            <article className="panel stack brief" aria-live="polite">
              <QuoteSummary quote={quote} />
              {quote.status === "offered" && (
                <>
                  <p>
                    الموافقة بتبلغ الفريق بقرارك. هنأكد معاك التنفيذ والدفع بشكل
                    منفصل.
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
                <p>وصلت موافقتك للفريق. التنفيذ والدفع في انتظار التأكيد.</p>
              )}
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
          <Link href="/quote" className="text-link">
            طلب عرض سعر جديد
          </Link>
        </section>
      </div>
    </StoreFrame>
  );
}

const nextStep: Record<OrderStatus, string> = {
  new: "استلمنا الطلب. الخطوة الجاية مراجعة التصميم.",
  design_review: "راجع المعاينة هنا لما تكون جاهزة.",
  approved: "النسخة معتمدة. التنفيذ بعد تأكيد أي دفعة مطلوبة.",
  production: "الطباعة بدأت. تابع الحالة هنا لحد ما تجهز.",
  ready: "الطباعة جاهزة وفي انتظار الشحن.",
  shipped: "الطلب خرج للتوصيل.",
  delivered: "تم التسليم. تقدر تعيد الطلب بالأسعار الحالية.",
  cancelled: "الطلب اتلغى. لو دفعت تواصل مع المطبعة لمراجعة المبلغ.",
};
