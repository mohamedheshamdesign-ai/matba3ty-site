"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Trash2, ArrowUpLeft, Check } from "lucide-react";
import type { PublicCatalog } from "@/lib/pricing";
import { statusLabels } from "@/lib/schema";
import type { OrderStatus } from "@/lib/schema";
import { StoreFrame, readCart, saveCart, type CartItem } from "./store";
import { api, egp, uploadFile } from "@/lib/client";

interface Totals {
  subtotal: string;
  shipping: string;
  discount: string;
  total: string;
}
interface Confirmation {
  number: string;
  total: string;
  token?: string;
}
function PayButton({ number, token }: { number: string; token?: string }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  return (
    <>
      <button
        className="button"
        disabled={pending}
        onClick={async () => {
          setPending(true);
          try {
            const result = await api<{ url: string }>("paymob", {
              number,
              token,
            });
            window.location.href = result.url;
          } catch (e) {
            setError((e as Error).message);
            setPending(false);
          }
        }}
      >
        الدفع عبر باي موب
      </button>
      {error && <p role="alert">{error}</p>}
    </>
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
  const [progress, setProgress] = useState(0);
  const [discountCode, setDiscount] = useState("");
  const [totals, setTotals] = useState<Totals>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState<Confirmation>();
  const [idempotencyKey, setIdempotency] = useState("");
  useEffect(() => {
    const load = () => {
      setItems(readCart());
      setLoaded(true);
      setIdempotency(crypto.randomUUID());
    };
    const timer = window.setTimeout(load, 0);
    return () => window.clearTimeout(timer);
  }, []);
  function invalidate() {
    setTotals(undefined);
    setReceipt(undefined);
    setError("");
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
        }) => ({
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
    setBusy(true);
    try {
      setError("");
      setReceipt(undefined);
      setProgress(0);
      const result = await uploadFile(file, "receipt", setProgress);
      setReceipt(result.id);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (!totals)
        setTotals(
          await api<Totals>("orders/preview", {
            ...payload(),
            reviewBeforeTransfer: true,
          }),
        );
      else {
        const result = await api<Confirmation>("orders", {
          ...payload(),
          expectedTotal: totals.total,
        });
        setConfirmation(result);
        localStorage.setItem("mt_last_order", JSON.stringify(result));
        saveCart([]);
      }
    } catch (error) {
      setError((error as Error).message);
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
          <p className="price">{egp(confirmation.total)}</p>
          {payment === "paymob" && paymob && <PayButton {...confirmation} />}
          <p>احتفظ برقم الطلب ورمز التتبّع. الرمز خاص بيك.</p>
          {confirmation.token && (
            <code className="token" dir="ltr">
              {confirmation.token}
            </code>
          )}
          <Link className="button" href="/track">
            تابع طلبك <ArrowUpLeft />
          </Link>
        </div>
      </StoreFrame>
    );
  return (
    <StoreFrame catalog={catalog}>
      <h1 className="page-title">خطوة أخيرة لفكرتك.</h1>
      {!loaded ? (
        <p>بنجهّز السلة…</p>
      ) : !items.length ? (
        <div className="panel stack">
          <p>لسه مفيش مطبوعات في السلة.</p>
          <Link className="button" href="/#products">
            اختار مطبوعاتك
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className="grid checkout-grid">
          <div className="stack">
            <section className="panel stack">
              <h2>مطبوعاتك</h2>
              {items.map((item) => (
                <article className="cart-item" key={item.key}>
                  <div>
                    <h3>{item.name}</h3>
                    <p>
                      {item.options} · {item.quantity} قطعة
                    </p>
                    <small className="muted">{item.fileName}</small>
                  </div>
                  <div>
                    <strong>{egp(item.price)}</strong>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`إزالة ${item.name}`}
                      onClick={() => {
                        const next = items.filter(
                          (value) => value.key !== item.key,
                        );
                        setItems(next);
                        saveCart(next);
                        invalidate();
                        setIdempotency(crypto.randomUUID());
                      }}
                    >
                      <Trash2 size={18} />
                    </button>
                  </div>
                </article>
              ))}
              <small className="muted">
                السعر النهائي بيتراجع من السيرفر قبل تأكيد الطلب.
              </small>
            </section>
            <section className="panel stack">
              <h2>نوصل لك فين؟</h2>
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
                        setCustomer({ ...customer, [key]: event.target.value });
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
                        {item.name} — {egp(item.fee)}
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
              {paymob && (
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
                الدفع عند الاستلام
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
                        {catalog.settings.transferInstructions}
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
          </div>
          <aside className="panel stack order-summary">
            <h2>ملخص الطلب</h2>
            <label className="field">
              كود الخصم (اختياري)
              <input
                value={discountCode}
                maxLength={30}
                onChange={(event) => {
                  setDiscount(event.target.value);
                  invalidate();
                }}
              />
            </label>
            {totals ? (
              <>
                <div className="row between">
                  <span>المطبوعات</span>
                  <b>{egp(totals.subtotal)}</b>
                </div>
                <div className="row between">
                  <span>الشحن</span>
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
                {error}
              </p>
            )}
            {totals && payment === "transfer" && !receiptId && (
              <p role="status">ارفع إيصال التحويل بعد مراجعة المبلغ.</p>
            )}
            <button
              disabled={
                busy || Boolean(totals && payment === "transfer" && !receiptId)
              }
              className="button"
              type="submit"
            >
              {busy ? "لحظة…" : totals ? "تأكيد الطلب" : "راجع الإجمالي"}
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
  const [reviewed, setReviewed] = useState("");
  const [feedback, setFeedback] = useState("");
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
      } else setOrder(await api<Tracked>("tracking", data, "PATCH"));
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
      try {
        const last = JSON.parse(
          localStorage.getItem("mt_last_order") || "null",
        );
        if (last) {
          setNumber(last.number);
          setToken(last.token || "");
        }
      } catch {}
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <StoreFrame catalog={catalog}>
      <div className="tracking-wrap stack">
        <div>
          <div className="eyebrow">معاك خطوة بخطوة</div>
          <h1 className="page-title">طلبك وصل لفين؟</h1>
          <p className="muted">
            اكتب رقم الطلب ورمز التتبّع اللي ظهر لك بعد التأكيد.
          </p>
        </div>
        <form
          className="panel stack"
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy(true);
            setError("");
            try {
              setOrder(await api<Tracked>("tracking", { number, token }));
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
              maxLength={40}
              onChange={(event) => {
                setOrder(undefined);
                setNumber(event.target.value);
              }}
            />
          </label>
          <label className="field">
            رمز التتبّع
            <input
              dir="ltr"
              value={token}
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
                {line.productName} — {line.quantity} قطعة · {egp(line.price)}
              </p>
            ))}
            <strong>إجمالي الطلب: {egp(order.total)}</strong>
            {order.payment !== "cod" && (
              <p>
                {order.paymentVerified ? "تم تأكيد الدفع" : "الدفع غير مؤكد"}
              </p>
            )}
            {order.payment === "paymob" &&
              !order.paymentVerified &&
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
      </div>
    </StoreFrame>
  );
}
