"use client";
import { isPrelaunch } from "@/lib/prelaunch";
import { StagingMessage } from "./staging-message";
import Link from "next/link";
import { useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { api, uploadFile, normalizePhone } from "@/lib/client";
import type { PublicCatalog } from "@/lib/pricing";
import type { QuoteFields } from "@/lib/quote-handoff";
import { StoreFrame } from "./store";
import { CopyButton } from "./checkout";
import { type Quote, QuoteSummary, quoteMessage } from "./quote-summary";

type Attachment = { id: string; name: string };
function blank(id: string, product = "") {
  return {
    id,
    product,
    quantity: "",
    width: "",
    height: "",
    notes: "",
    files: [] as Attachment[],
  };
}
type Item = ReturnType<typeof blank>;

export function QuoteRequest({
  catalog,
  initial,
  fields,
}: {
  catalog: PublicCatalog;
  initial: string;
  fields?: QuoteFields;
}) {
  const [items, setItems] = useState(() => [
    { ...blank("first", initial), ...fields },
  ]);
  const [carried, setCarried] = useState(!!fields);
  const overLimit = items.some((item) => item.notes.length > 1000);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<Quote & { token?: string }>();
  const [review, setReview] = useState(false);
  const [contact, setContact] = useState({
    name: "",
    phone: "",
    destination: "",
  });
  const key = useRef("");
  const products = [...catalog.products, ...catalog.inquiries];
  function change(id: string, patch: Partial<Item>) {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
  }
  async function attach(item: Item, files: File[]) {
    setError("");
    if (files.length + item.files.length > 3)
      return setError("ارفع لحد ٣ ملفات لكل بند.");
    const attached = [...item.files];
    try {
      for (const file of files) {
        setBusy("جاري الرفع…");
        const saved = await uploadFile(file, "design", (percent) =>
          setBusy(`${file.name} · ${percent}%`),
        );
        attached.push(saved);
        change(item.id, { files: [...attached] });
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || overLimit) return;
    setError("");
    if (!review) {
      if (items.some((i) => !!i.width !== !!i.height))
        return setError(
          "اكتب العرض والارتفاع مع بعض بالمليمتر، أو سيب الاتنين فاضيين.",
        );
      if (items.some((i) => !i.product && !i.notes.trim()))
        return setError("اوصف الطلب المخصص في الملاحظات.");
      setReview(true);
      window.scrollTo(0, 0);
      return;
    }
    setBusy("جاري إرسال المواصفات…");
    key.current ||= crypto.randomUUID();
    try {
      // Establish the guest cookie before a response can be lost after commit.
      await api("quotations", { action: "prepare" });
      const response = await api<Quote & { token?: string }>("quotations", {
        key: key.current,
        ...contact,
        items: items.map((i) => ({
          ...i,
          quantity: Number(i.quantity),
          width: i.width ? Number(i.width) : undefined,
          height: i.height ? Number(i.height) : undefined,
          files: i.files.map((f) => f.id),
        })),
      });
      setResult(response);
      window.scrollTo(0, 0);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy("");
    }
  }
  return (
    <StoreFrame catalog={catalog}>
      <div className="brief stack">
        {!catalog.requestsOpen ? (
          <section className="panel stack" role="status">
            <h1 className="page-title">استقبال الطلبات متوقف مؤقتًا</h1>
            <p>لسه بنجهّز لاستقبال طلبات الطباعة. تقدر تتصفح المنتجات وترجع لنا بعدين، أو تتابع عرض سعر سابق.</p>
            <Link className="button" href="/#products">تصفح المطبوعات</Link>
            <Link className="text-link" href="/track#quotes">متابعة عروض الأسعار السابقة</Link>
          </section>
        ) : result ? (
          <section className="panel stack" role="status">
            <h1 className="page-title">استلمنا طلب التسعير</h1>
            {isPrelaunch() && <p className="notice">الطلب محفوظ لمراجعة صاحب المطبعة. تأكيد الطلب بيتم مع خدمة العملاء على واتساب، ومفيش دفع أونلاين.</p>}
            <QuoteSummary quote={result} />
            <p>
              هنراجع إمكانية التنفيذ والتكلفة. تابع الرد في عروض الأسعار.{" "}
              {result.token ? "احتفظ بالرقم والرمز الخاص لفتح العرض من جهاز تاني." : "احتفظ برقم الطلب وتابع العرض من نفس المتصفح."}
            </p>
            {result.token && (
              <p className="order-ref"><span>رمز العرض:</span> <code className="token" dir="ltr">{result.token}</code> <CopyButton value={result.token} label="نسخ رمز العرض" /></p>
            )}
            <StagingMessage channel="whatsapp" />
            {catalog.settings.whatsapp && (
              <a
                className="button"
                target="_blank"
                rel="noreferrer"
                href={quoteMessage(result, catalog.settings.whatsapp)}
              >
                كمّل على واتساب بملخص المواصفات
              </a>
            )}
            <Link className="button secondary" href="/track#quotes">
              متابعة عروض الأسعار
            </Link>
          </section>
        ) : (
          <>
            <div>
              <h1 className="page-title">
                {review ? "راجع طلب التسعير" : "محتاج عرض سعر؟"}
              </h1>
              <p className="muted">
                احكي لنا عايز تطبع إيه. هنراجع الخامات والكمية والتسليم قبل
                تحديد السعر. مفيش دفع أونلاين أو التزام بالطباعة دلوقتي.
              </p>
            </div>
            <form className="stack" onSubmit={submit}>
              {review ? (
                <section className="panel stack">
                  {items.map((i) => (
                    <div className="brief-line" key={i.id}>
                      <strong>
                        {products.find((p) => p.id === i.product)?.name ||
                          "طلب مخصص"}{" "}
                        × {i.quantity}
                      </strong>
                      {i.width && (
                        <p>
                          <bdi dir="ltr">
                            {i.width} × {i.height}
                          </bdi>{" "}
                          مم
                        </p>
                      )}
                      {i.notes && <p><span className="muted">المواصفات: </span>{i.notes}</p>}
                      {i.files.map((f) => (
                        <div dir="auto" key={f.id}>
                          {f.name}
                        </div>
                      ))}
                    </div>
                  ))}
                  <p>
                    {contact.name} · <bdi dir="ltr">{contact.phone}</bdi> ·{" "}
                    {contact.destination}
                  </p>
                  <button
                    className="text-link"
                    type="button"
                    disabled={!!busy}
                    onClick={() => setReview(false)}
                  >
                    تعديل المواصفات
                  </button>
                </section>
              ) : (
                <fieldset className="stack" disabled={!!busy}>
                  {items.map((i, n) => (
                    <section className="panel stack" key={i.id}>
                      <div className="row between">
                        <h2>المطبوع {n + 1}</h2>
                        {items.length > 1 && (
                          <button
                            className="icon-button"
                            type="button"
                            aria-label={`حذف البند ${n + 1}`}
                            onClick={() =>
                              setItems(items.filter((v) => v.id !== i.id))
                            }
                          >
                            <Trash2 />
                          </button>
                        )}
                      </div>
                      {carried && i.id === "first" && (
                        <p className="notice">
                          نقلنا اختياراتك بس، من غير ملفات أو سعر. عدّل اللي
                          محتاجه قبل الإرسال.
                        </p>
                      )}
                      <div className="grid two">
                        <label>
                          نوع المنتج
                          <select
                            name="product"
                            value={i.product}
                            onChange={(e) => {
                              const product = e.target.value;
                              if (carried && i.id === "first" && fields) {
                                setCarried(false);
                                const sameSize =
                                  i.width === fields.width &&
                                  i.height === fields.height;
                                change(i.id, {
                                  product,
                                  ...(sameSize && { width: "", height: "" }),
                                  ...(i.notes === fields.notes && {
                                    notes: "",
                                  }),
                                });
                              } else change(i.id, { product });
                            }}
                          >
                            <option value="">طلب مخصص أو محتاج مساعدة</option>
                            {products.map((p) => (
                              <option value={p.id} key={p.id}>
                                {p.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          الكمية المطلوبة
                          <input
                            type="number"
                            inputMode="numeric"
                            name="quantity"
                            min="1"
                            max="10000000"
                            required
                            value={i.quantity}
                            onChange={(e) =>
                              change(i.id, { quantity: e.target.value })
                            }
                          />
                        </label>
                      </div>
                      <details open={i.width || i.height ? true : undefined}>
                        <summary>مقاس خاص بالمليمتر (اختياري)</summary>
                        <div className="grid two">
                          {(["width", "height"] as const).map((k) => (
                            <label key={k}>
                              {k === "width" ? "العرض" : "الارتفاع"} بالمليمتر
                              <input
                                type="number"
                                min="0.1"
                                step="0.1"
                                max="100000"
                                name={k}
                                value={i[k]}
                                onChange={(e) =>
                                  change(i.id, { [k]: e.target.value })
                                }
                              />
                            </label>
                          ))}
                        </div>
                      </details>
                      <label>
                        الاستخدام والمواصفات المطلوبة
                        <textarea
                          name="notes"
                          required={!i.product}
                          maxLength={i.notes.length > 1000 ? undefined : 1000}
                          aria-invalid={i.notes.length > 1000}
                          placeholder="مثلاً هوزّعها في معرض ومحتاج مساعدة في اختيار الورق"
                          value={i.notes}
                          onChange={(e) =>
                            change(i.id, { notes: e.target.value })
                          }
                        />
                        {i.notes.length > 1000 && (
                          <small className="error block mt-2" role="alert">
                            اختصر المواصفات قبل المراجعة. الحد ١٠٠٠ حرف. عدد
                            الحروف الزائدة {i.notes.length - 1000}.
                          </small>
                        )}
                      </label>
                      <label className="upload-box">
                        تصميم أو صورة مرجعية (اختياري)
                        <input
                          type="file"
                          className="picker-input"
                          multiple
                          accept=".pdf,.ai,.psd,.png,.jpg,.jpeg"
                          disabled={i.files.length >= 3}
                          onChange={(e) => {
                            void attach(i, Array.from(e.target.files ?? []));
                            e.target.value = "";
                          }}
                        />
                        <span className="picker-action">اختار الملفات</span>
                        <small role="status">
                          {i.files.length
                            ? `عدد الملفات المرفقة: ${i.files.length}`
                            : "مفيش ملفات مرفقة"}
                        </small>
                        <small>
                          لحد ٣ ملفات · كل ملف حتى ٢٠ ميجا · PDF / AI / PSD /
                          PNG / JPG
                        </small>
                      </label>
                      {i.files.map((f) => (
                        <div className="row between" key={f.id}>
                          <bdi>{f.name}</bdi>
                          <button
                            type="button"
                            className="text-link"
                            onClick={() =>
                              change(i.id, {
                                files: i.files.filter((x) => x.id !== f.id),
                              })
                            }
                          >
                            إزالة
                          </button>
                        </div>
                      ))}
                    </section>
                  ))}
                  {items.length < 8 && (
                    <button
                      type="button"
                      className="button secondary"
                      onClick={() =>
                        setItems([...items, blank(crypto.randomUUID())])
                      }
                    >
                      <Plus />
                      أضف مطبوع تاني
                    </button>
                  )}
                  <section className="panel stack">
                    <h2>التواصل والتسليم</h2>
                    <label>
                      الاسم
                      <input
                        name="name"
                        autoComplete="name"
                        required
                        minLength={2}
                        maxLength={100}
                        value={contact.name}
                        onChange={(e) =>
                          setContact({ ...contact, name: e.target.value })
                        }
                      />
                    </label>
                    <label>
                      رقم الموبايل المصري
                      <input
                        name="phone"
                        type="tel"
                        autoComplete="tel"
                        dir="ltr"
                        pattern="01[0125][0-9]{8}"
                        title="رقم موبايل مصري من ١١ رقم"
                        required
                        value={contact.phone}
                        onChange={(e) =>
                          setContact({
                            ...contact,
                            phone: normalizePhone(e.target.value),
                          })
                        }
                      />
                    </label>
                    <label>
                      عنوان التسليم بالتفصيل
                      <small>اكتب المحافظة والمنطقة والشارع ورقم المبنى عشان نقدر نراجع التوصيل لو وافقت على العرض. اكتب الموعد المفضل في الملاحظات، وهنأكد إمكانية التنفيذ معاك.</small>
                      <input
                        name="destination"
                        required
                        minLength={10}
                        maxLength={200}
                        value={contact.destination}
                        onChange={(e) =>
                          setContact({
                            ...contact,
                            destination: e.target.value,
                          })
                        }
                      />
                    </label>
                  </section>
                </fieldset>
              )}
              {error && (
                <p className="error" role="alert">
                  {error}{" "}
                  {review && (
                    <Link href="/track#quotes" className="text-link">
                      راجع عروض الأسعار
                    </Link>
                  )}
                </p>
              )}
              <button
                type="submit"
                className="button"
                disabled={!!busy || overLimit}
              >
                {busy || (review ? "إرسال طلب التسعير" : "راجع المواصفات")}
              </button>
            </form>
          </>
        )}
      </div>
    </StoreFrame>
  );
}
