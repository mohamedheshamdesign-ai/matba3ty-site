"use client";
import { isPrelaunch } from "@/lib/prelaunch";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Trash2, ArrowUpLeft, Check } from "lucide-react";
import type { PublicCatalog } from "@/lib/pricing";
import { statusLabels } from "@/lib/schema";
import type { OrderStatus } from "@/lib/schema";
import { isStaging, outcomeLabels, type DemoOutcome } from "@/lib/staging";
import { StoreFrame, cartSnapshot, readCart, supportsCartLock, updateCart, type CartItem } from "./store";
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
import { ArtworkCheck } from "./artwork-check";
import { appendUniqueByKey } from "@/lib/cart-items";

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
function checkoutIdentity(items: CartItem[]) {
  const raw = localStorage.getItem("mt_checkout");
  const fallback = items[0]?.key || crypto.randomUUID();
  if (!raw) return fallback;
  const saved = JSON.parse(raw);
  if (!saved || typeof saved.key !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(saved.key) ||
      !Array.isArray(saved.lines) || saved.lines.length < 1 || saved.lines.length > 20 ||
      !saved.lines.every((key: unknown) => typeof key === "string" && key.length > 0))
    throw new Error("راجع آخر طلباتك قبل تأكيد طلب جديد.");
  return items.some(item => saved.lines.includes(item.key)) ? saved.key : fallback;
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
  const [cartWarning, setCartWarning] = useState("");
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
  const [receiptUploaded, setReceiptUploaded] = useState(false);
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
  const [replacement, setReplacement] = useState<{
    target: CartItem;
    file: File;
    error?: string;
  }>();
  const [designProgress, setDesignProgress] = useState(0);
  const replacementPanel = useRef<HTMLDivElement>(null);
  const pickerToFocus = useRef<string | null>(null);
  const transitionHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (busy) return;
    if (replacement) replacementPanel.current?.focus();
    else if (pickerToFocus.current) {
      document.querySelector<HTMLInputElement>(`[data-cart-picker="${CSS.escape(pickerToFocus.current)}"]`)?.focus();
      pickerToFocus.current = null;
    }
  }, [replacement, busy]);
  useEffect(() => {
    if (confirmation || pending) transitionHeading.current?.focus();
  }, [confirmation, pending]);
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
      const cart = cartSnapshot();
      setItems(cart ?? []);
      try {
        if (!cart) throw new Error("Unreadable cart");
        setIdempotency(checkoutIdentity(cart));
        setCartWarning("");
      } catch {
        setCartWarning("تعذّر مراجعة السلة المحفوظة. احتفظنا بالبيانات. راجع آخر طلباتك وتواصل مع المطبعة قبل طلب جديد.");
      }
      setLoaded(true);
      return cart;
    };
    const timer = window.setTimeout(load, 0);
    function changed(event: StorageEvent) {
      if (event.key !== "mt_cart" && event.key !== "mt_checkout" && event.key !== null) return;
      const cart = load();
      setReplacement(draft => {
        if (!draft || !cart || cart.some(line => line.confirmedIn)) return undefined;
        const target = cart.find(line => line.key === draft.target.key);
        return JSON.stringify(target) === JSON.stringify(draft.target) ? draft : undefined;
      });
      setTotals(undefined);
      reviewVersion.current++;
      setError("السلة اتغيّرت في صفحة تانية. راجع البنود والإجمالي من جديد.");
    }
    function changedInThisPage() {
      load();
      setReplacement(undefined);
      invalidate();
    }
    window.addEventListener("storage", changed);
    window.addEventListener("cart-change", changedInThisPage);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("storage", changed);
      window.removeEventListener("cart-change", changedInThisPage);
    };
  }, []);
  function invalidate() {
    reviewVersion.current++;
    setTotals(undefined);
    setError("");
  }
  async function editCart(change: (current: CartItem[]) => CartItem[], version: number) {
    let stale = false;
    try {
      await updateCart(current => {
        if (version !== reviewVersion.current || JSON.stringify(current) !== JSON.stringify(items)) {
          stale = true;
          throw new Error("Cart changed");
        }
        return change(current);
      });
    } catch (error) {
      if (!stale) throw error;
      setReplacement(undefined);
      invalidate();
      setError("السلة اتغيّرت. حدّث الصفحة وراجع البنود قبل التأكيد.");
    }
  }
  async function replaceArtwork(item: CartItem) {
    if (!replacement || replacement.target.key !== item.key || busy || pending || previousSubmission || hasConflicts) return;
    const version = reviewVersion.current;
    const { file } = replacement;
    setDesignProgress(0);
    setBusy(true);
    try {
      const upload = await uploadFile(file, "design", setDesignProgress, true);
      if (!upload.id || !upload.name) throw new Error("الرفع ما اكتملش. جرّب تاني.");
      try {
        await editCart(current => current.map(line => line.key === item.key
          ? { ...line, uploadId: upload.id, fileName: upload.name } : line), version);
      } catch {
        throw new Error("تعذّر حفظ التصميم في السلة. راجع مساحة التخزين.");
      }
    } catch (error) {
      if (reviewVersion.current === version) setReplacement({
        ...replacement,
        error: error instanceof UnconfirmedResponse ? "تعذّر تأكيد رفع الملف. جرّب إعادة محاولة الرفع." : (error as Error).message,
      });
    } finally {
      setBusy(false);
    }
  }
  async function changeQuantity(item: CartItem, quantity: number) {
    if (busy || pending || item.packId || quantity === item.quantity) return;
    invalidate();
    const version = reviewVersion.current;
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
      await editCart(current => current.map(line => line.key === item.key
        ? { ...line, quantity, price, options } : line), version);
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
      setProgress(0);
      const result = await uploadFile(file, "receipt", setProgress);
      if (reviewVersion.current === version) {
        setReceipt(result.id);
        setReceiptUploaded(true);
      }
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function confirmed(result: Confirmation, originalItems: CartItem[]) {
    const submitted = new Map(originalItems.map((item) => [item.key, item]));
    let changedFromReview = false;
    try {
      await updateCart(current => {
        changedFromReview = JSON.stringify(current) !== JSON.stringify(originalItems);
        return current.flatMap((item) => {
          const original = submitted.get(item.key);
          if (!original) return [item];
          if (JSON.stringify(original) === JSON.stringify(item)) return [];
          return [{ ...item, confirmedIn: result.number }];
        });
      });
      setChangedDuringConfirmation(changedFromReview);
    } catch {
      setStorageWarning("الطلب اتأكد لكن تعذّر تحديث السلة. راجع التتبّع قبل أي طلب جديد.");
    }
    setConfirmation(result);
    setPending(undefined);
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
      await confirmed(saved, pending.items);
      setPayment(pending.submission.payment);
    } catch (error) {
      setLookupError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || hasConflicts || pending || replacement) return;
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
          await updateCart(current => {
            if (JSON.stringify(current) !== JSON.stringify(items) || checkoutIdentity(current) !== submission.idempotencyKey)
              throw new Error("السلة اتغيّرت. راجع البنود والإجمالي من جديد.");
            localStorage.setItem("mt_checkout", JSON.stringify({
              key: submission.idempotencyKey,
              lines: items.map(item => item.key),
            }));
            return current;
          });
          const result = await api<Confirmation>("orders", submission);
          if (!result?.number || result.total !== submission.expectedTotal)
            throw new UnconfirmedResponse();
          await confirmed(result, items);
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
          <h1 className="page-title" tabIndex={-1} ref={transitionHeading}>طلبك وصلنا!</h1>
          <p>{isPrelaunch() ? "تم حفظ طلبك للمراجعة. الطلب بانتظار تأكيد صاحب المطبعة، ولم يبدأ التنفيذ أو الدفع أو الشحن." : "هنراجع التصميم والمواصفات قبل الطباعة."}</p>
          <strong dir="ltr">{confirmation.number}</strong>
          {storageWarning && <p className="notice" role="status">{storageWarning}</p>}
          {changedDuringConfirmation && (
            <p className="notice" role="alert">
              فيه تعديل في السلة بعد الإرسال. التعديل مش ضمن الطلب المؤكد. راجع
              الطلب قبل ما تطلب تاني.
            </p>
          )}
          <p className="price">{isPrelaunch() && <small>الإجمالي التقديري </small>}{egp(confirmation.total)}</p>
          {payment === "paymob" && paymob && !isStaging() && !isPrelaunch() && confirmation.token && (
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
          <h1 className="page-title" tabIndex={-1} ref={transitionHeading}>التأكيد لسه ما وصلش</h1>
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
      {isPrelaunch() && <p className="notice">استقبال طلبات الطباعة متوقف مؤقتاً. يمكنك تصفح المنتجات ومراجعة الطلبات السابقة.</p>}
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
      ) : cartWarning ? (
        <div className="panel stack">
          <p className="notice" role="alert">{cartWarning}</p>
          <Link className="text-link" href="/track">راجع آخر طلباتك</Link>
          <Link className="text-link" href="/contact">تواصل مع المطبعة</Link>
        </div>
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
            {catalog.requestsOpen ? "الطلب المباشر متوقف مؤقتًا. احتفظنا بالسلة. تقدر تبعت مواصفاتك للتسعير." : "استقبال الطلبات متوقف مؤقتاً. السلة محفوظة على هذا الجهاز. تقدر تكمّل تصفح المنتجات أو تتابع طلباتك السابقة."}
          </p>
          {catalog.requestsOpen ? <Link className="button" href="/quote">طلب عرض سعر</Link>
            : <Link className="button secondary" href="/#products">تصفح المنتجات</Link>}
        </div>
      ) : (
        <form onSubmit={submit} className="grid checkout-grid">
          <fieldset className="stack" disabled={busy}>
            {!supportsCartLock() && <p className="notice" role="status">عدّل السلة في صفحة واحدة بس. اقفل أي صفحة تانية للسلة وراجع البنود والإجمالي قبل التأكيد.</p>}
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
                              !!replacement || (payment === "transfer" && !!totals)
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
                      {!hasConflicts && !previousSubmission && !(payment==='transfer' && totals) && (
                        replacement?.target.key===item.key ? <div className="cart-replace" role="group" ref={replacementPanel} tabIndex={-1} aria-label={`تغيير التصميم للبند ${index+1}`}>
                          <p>التصميم الجديد للبند {index+1} · <bdi>{replacement.file.name}</bdi></p>
                          <small>ارفع تصميم البند ده بس. راجع المقاس{item.sides===2?' واجمع الوش والضهر في ملف واحد':''}. الكمية والمواصفات هتفضل زي ما هي.</small>
                          {replacement.file.size<=20*1024*1024 && /\.pdf$/i.test(replacement.file.name) && <ArtworkCheck file={replacement.file} size={catalog.sizes.find(size=>size.id===item.sizeId)} sides={item.sides}/>}
                          {busy && <progress aria-label="رفع التصميم" max={100} value={designProgress}/>}
                          {replacement.error && <p role="alert" className="error">{replacement.error} لسه التصميم الأصلي في السلة.</p>}
                          <div className="row"><button className="button secondary" type="button" onClick={()=>replaceArtwork(item)}>
                            {replacement.error ? "إعادة محاولة الرفع" : "استخدم التصميم الجديد"}
                          </button>
                          <button type="button" className="text-link" onClick={()=>setReplacement(undefined)}>احتفظ بالأصلي</button></div>
                        </div> : !replacement && <label className="cart-file-change text-link">تغيير التصميم
                          <input type="file" data-cart-picker={item.key} aria-label={`تغيير تصميم البند ${index+1}`} accept=".pdf,.ai,.psd,.png,.jpg,.jpeg" onChange={event=>{
                            const file=event.target.files?.[0];event.target.value='';
                            if(file){invalidate();pickerToFocus.current=item.key;setReplacement({target:item,file});}
                          }}/>
                        </label>
                      )}
                      {item.artworkNote && <p>{item.artworkNote}</p>}
                      {item.confirmedIn && (
                        <p role="alert" className="notice">
                          التصميم أو الكمية اتغيّروا أثناء تأكيد طلب{" "}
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
                        disabled={!!replacement}
                        aria-label={`إزالة ${item.name}`}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await editCart(current => current.filter(value => value.key !== item.key), reviewVersion.current);
                          } catch {
                            setError("تعذّر تحديث السلة. راجع مساحة التخزين وحاول تاني.");
                          } finally {
                            setBusy(false);
                          }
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
                {catalog.settings.minimumOrder !== undefined && <>الحد الأدنى للمطبوعات {egp(catalog.settings.minimumOrder)}</>}
              </small>
              <Link className="text-link" href="/#products">
                إضافة مطبوعات تانية
              </Link>
              {catalog.requestsOpen && <Link className="text-link" href="/quote">محتاج مواصفات مختلفة؟ اطلب عرض سعر منفصل</Link>}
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
              <h2>{isPrelaunch() ? "طلب للمراجعة بدون دفع" : "طريقة الدفع"}</h2>
              {receiptUploaded && <p className="notice" role="status">احتفظنا بإيصال التحويل. لو غيّرت بيانات الطلب أو المبلغ، تواصل مع المطبعة لمراجعة الإيصال قبل أي تحويل جديد.</p>}
              {paymob && !isStaging() && !isPrelaunch() && (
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
                  {isPrelaunch() ? "لا يوجد دفع الآن — بانتظار تأكيد صاحب المطبعة" : <>الدفع عند الاستلام{isStaging() ? " — اختبار فقط" : ""}</>}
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
                      <small>لو حوّلت المبلغ ومحتاج تغيّر التصميم، تواصل مع المطبعة قبل أي تعديل أو تحويل جديد.</small>
                      {!receiptId && <button type="button" className="text-link" onClick={invalidate}>لسه ما حوّلتش، ارجع لتعديل البنود</button>}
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
                  <bdi>{line.productName}</bdi> · {items[index].packId?'باقة واحدة':`${items[index].quantity} قطعة`} · {line.options}
                  <br />التصميم: <bdi className="[overflow-wrap:anywhere]">{items[index].fileName}</bdi>
                </small>)}
                <div className="row between">
                  <span>المطبوعات</span>
                  <b>{egp(totals.subtotal)}</b>
                </div>
                <div className="row between">
                  <span>{isPrelaunch() ? "تقدير التوصيل" : "الشحن"} · {totals.shippingName}</span>
                  <b>{egp(totals.shipping)}</b>
                </div>
                <div className="row between">
                  <span>الخصم</span>
                  <b>{egp(totals.discount)}</b>
                </div>
                <div className="row between total">
                  <span>{isPrelaunch() ? "الإجمالي التقديري" : "الإجمالي"}</span>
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
            {replacement && <p role="status">أكّد تغيير التصميم أو اختار الاحتفاظ بالأصلي قبل مراجعة الإجمالي.</p>}
            <button
              disabled={
                hasConflicts ||
                !!replacement ||
                busy ||
                Boolean(totals && payment === "transfer" && !receiptId)
              }
              className="button"
              type="submit"
            >
              {busy
                ? "لحظة…"
                : totals
                    ? isPrelaunch() ? "أرسل الطلب للمراجعة" : "تأكيد الطلب"
                    : "راجع الإجمالي"}
            </button>
            <small>
              {isPrelaunch() ? "بإرسال طلبك، بتوافق على" : "بتأكيدك، بتوافق على"}{" "}
              <Link className="text-link" href="/policies">
                سياسة الطلبات
              </Link>
              {isPrelaunch() ? ". الطلب يحتاج تأكيد صاحب المطبعة. التنفيذ والدفع والشحن متوقفون خلال الإطلاق الأولي." : ". مش بنبدأ الطباعة غير بعد مراجعة الملف."}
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
    orders: { number: string; status: OrderStatus }[];
    quotes: { number: string; status: Quote["status"] }[];
  }>();
  const [quote, setQuote] = useState<Quote>();
  const [qNumber, setQNumber] = useState("");
  const [qToken, setQToken] = useState("");
  const [authorizedQuote, setAuthorizedQuote] = useState<{ number: string; token: string }>();
  const [qError, setQError] = useState("");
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
      setQError((err as Error).message);
      setQuote(undefined);
      setAuthorizedQuote(undefined);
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
        const cart = cartSnapshot();
        if (!cart) throw new Error("تعذّر قراءة السلة المحفوظة. راجع السلة الأول.");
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
          throw new Error("السلة تسع ٢٠ منتج. راجع السلة الأول.");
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
            throw new Error("السلة تسع ٢٠ منتج. راجع السلة الأول.");
          return next;
        });
        localStorage.removeItem(storageKey);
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
                   setQuoteAccess(undefined);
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
            setQuoteAccess(undefined);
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
            <strong>{isPrelaunch() ? "الإجمالي التقديري" : "إجمالي الطلب"}: {egp(order.total)}</strong>
            <p className="muted">{isPrelaunch() ? "طلب محفوظ للمراجعة. التنفيذ والدفع والشحن متوقفون خلال الإطلاق الأولي." : nextStep[order.status]}</p>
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
              !isPrelaunch() &&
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
                  {order.lines.length > 1 && (
                    <p className="notice">الموافقة بتشمل كل بنود الطلب ({order.lines.length}). راجع كل التصميمات في الملف، ولو فيه تصميم ناقص أو محتاج تعديل، اطلب تعديل قبل الموافقة.</p>
                  )}
                  {!isPrelaunch() && <button
                    disabled={busy || reviewed !== order.proof.id}
                    className="button"
                    onClick={() => respond("approve")}
                  >
                    {order.lines.length > 1 ? "راجعت كل البنود وأوافق على طباعتها" : "راجعت النسخة وأوافق على طباعتها"}
                  </button>}
                  {isPrelaunch() && <p className="notice">اعتماد الطباعة متوقف خلال الإطلاق الأولي؛ يمكنك مراجعة الملف وطلب تعديل.</p>}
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
            {catalog.requestsOpen && <button
              disabled={busy}
              className="button secondary"
              onClick={() => respond("reorder")}
            >
              {isPrelaunch() ? "أضف نفس الملفات للسلة لمراجعة تقدير جديد" : "أعد الطلب بنفس الملفات بالسعر الحالي"}
            </button>}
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
                      {isPrelaunch() ? "أسجّل موافقتي المبدئية" : "أوافق على العرض"}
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
          {catalog.requestsOpen && <Link href="/quote" className="text-link">
            طلب عرض سعر جديد
          </Link>}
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
