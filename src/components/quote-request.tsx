"use client";
import { isPrelaunch } from "@/lib/prelaunch";
import { StagingMessage } from "./staging-message";
import Link from "next/link";
import { useId, useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { api, uploadFile, normalizePhone } from "@/lib/client";
import type { PublicCatalog } from "@/lib/pricing";
import type { QuoteFields } from "@/lib/quote-handoff";
import { StoreFrame, WhatsAppIcon } from "./v2/storefront";
import { CopyButton } from "./checkout";
import { type Quote, QuoteSummary } from "./quote-summary";
import { recordWhatsAppClick } from "@/lib/record-whatsapp";
import { storedAttributionRef, withAttributionRef } from "@/lib/attribution";
import {
  resolvedChoices, defaultSelections, normalizeSelections,
  choiceLabels, deriveLineFields, type SelectedChoice,
} from "./options";
import { CustomerChoices, DesignQuestion, DESIGN_STATES, type DesignStateId } from "./v2/choices";
import { catalogFilter } from "@/lib/discovery";

type Attachment = { id: string; name: string };
export const GOVERNORATES = [
  "القاهرة", "الجيزة", "الإسكندرية", "الدقهلية", "البحر الأحمر", "البحيرة",
  "الفيوم", "الغربية", "الإسماعيلية", "المنوفية", "المنيا", "القليوبية",
  "الوادي الجديد", "السويس", "أسوان", "أسيوط", "بني سويف", "بورسعيد",
  "دمياط", "الشرقية", "جنوب سيناء", "كفر الشيخ", "مطروح", "الأقصر",
  "قنا", "شمال سيناء", "سوهاج",
];
function blank(id: string, product = "") {
  return {
    id,
    product,
    quantity: "",
    width: "",
    height: "",
    notes: "",
    files: [] as Attachment[],
    selectedChoices: [] as SelectedChoice[],
  };
}
type Item = ReturnType<typeof blank>;


type QuoteProduct = PublicCatalog["products"][number] | PublicCatalog["inquiries"][number];

/** Searchable, category-grouped product picker (I-6) replacing the one
 * huge <select> over the whole catalog. Typing filters with the same
 * synonyms/normalization as storefront search; «طلب مخصص» stays first. */
function ProductPicker({
  products, categories, value, onChange,
}: {
  products: QuoteProduct[];
  categories: PublicCatalog["categories"];
  value: string;
  onChange: (productId: string) => void;
}) {
  const selected = products.find((product) => product.id === value);
  const [draft, setDraft] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const term = draft?.trim() ?? "";
  const visible = term && term !== selected?.name
    ? products.filter(catalogFilter(term))
    : products;
  const groups = categories
    .map((category) => ({
      category,
      items: visible.filter((product) => product.categoryId === category.id),
    }))
    .filter((group) => group.items.length);
  const ungrouped = visible.filter(
    (product) => !categories.some((category) => category.id === product.categoryId),
  );
  function pick(productId: string) {
    onChange(productId);
    setDraft(null);
    setOpen(false);
    input.current?.focus();
  }
  const option = (productId: string, label: string) => (
    <li key={productId || "custom"} role="presentation">
      <button
        type="button"
        role="option"
        aria-selected={value === productId}
        className={value === productId ? "quote-picker-option selected" : "quote-picker-option"}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => pick(productId)}
      >
        {label}
      </button>
    </li>
  );
  return (
    <div
      className="quote-picker"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setOpen(false);
          setDraft(null);
        }
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.preventDefault();
          setOpen(false);
          setDraft(null);
          input.current?.focus();
          return;
        }
        if (!open || (event.key !== "ArrowDown" && event.key !== "ArrowUp")) return;
        const buttons = Array.from(
          event.currentTarget.querySelectorAll<HTMLButtonElement>(".quote-picker-option"),
        );
        const index = buttons.findIndex((button) => button === event.target);
        if (index < 0 && event.target !== input.current) return;
        event.preventDefault();
        const next = event.key === "ArrowDown"
          ? index + 1
          : index < 0 ? buttons.length - 1 : index - 1;
        (buttons[next] ?? input.current)?.focus();
      }}
    >
      <input type="hidden" name="product" value={value} />
      <input
        ref={input}
        type="search"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label="نوع المنتج — ابحث واختار"
        autoComplete="off"
        placeholder="ابحث: كروت، فلاير، علب…"
        value={draft ?? selected?.name ?? ""}
        onFocus={() => setOpen(true)}
        onChange={(event) => {
          setDraft(event.target.value);
          setOpen(true);
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          if (visible.length === 1) pick(visible[0].id);
          else setOpen(true);
        }}
      />
      {open && (
        <ul id={listId} role="listbox" aria-label="منتجات مطبعتي" className="quote-picker-list">
          {option("", "طلب مخصص أو محتاج مساعدة")}
          {groups.map(({ category, items }) => (
            <li key={category.id} role="presentation">
              <span className="quote-picker-group">{category.name}</span>
              <ul role="presentation">
                {items.map((product) => option(product.id, product.name))}
              </ul>
            </li>
          ))}
          {ungrouped.length > 0 && (
            <li role="presentation">
              <span className="quote-picker-group">منتجات تانية</span>
              <ul role="presentation">
                {ungrouped.map((product) => option(product.id, product.name))}
              </ul>
            </li>
          )}
          {!visible.length && (
            <li role="presentation">
              <span className="quote-picker-empty">
                مفيش منتج بالاسم ده — اختار «طلب مخصص» واوصف اللي محتاجه في الملاحظات.
              </span>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

export function QuoteRequest({
  catalog,
  initial,
  fields,
}: {
  catalog: PublicCatalog;
  initial: string;
  fields?: QuoteFields;
}) {
  const [items, setItems] = useState(() => {
    const first = { ...blank("first", initial), ...fields };
    if (!first.selectedChoices.length && initial) {
      const product = [...catalog.products, ...catalog.inquiries]
        .find((item) => item.id === initial);
      const groups = resolvedChoices(product);
      if (groups.length) first.selectedChoices = defaultSelections(groups);
    }
    return [first];
  });
  const [carried, setCarried] = useState(!!fields);
  const overLimit = items.some((item) => item.notes.length > 1000);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<Quote & { token?: string }>();
  const [review, setReview] = useState(false);
  const [design, setDesign] = useState<DesignStateId>("ready");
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
      if (items.some((i) => !Number(i.quantity) || Number(i.quantity) < 1))
        return setError("اكتب الكمية المطلوبة لكل مطبوع قبل المراجعة.");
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
        items: items.map((i, index) => ({
          ...i,
          notes: index === 0
            ? withAttributionRef(i.notes, storedAttributionRef()).slice(0, 1000)
            : i.notes,
          selectedChoices: normalizeSelections(
            resolvedChoices(products.find((p) => p.id === i.product)),
            i.selectedChoices,
          ),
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
  const summaryLines = items.map((item) => {
    const product = products.find((p) => p.id === item.product);
    const labels = choiceLabels(resolvedChoices(product), item.selectedChoices);
    const labelText = labels.join(" · ");
    let cleanNotes = item.notes.trim();
    if (labelText && cleanNotes.startsWith(labelText)) cleanNotes = cleanNotes.slice(labelText.length).replace(/^[\s·—-]+/, "");
    return [product?.name || "طلب مخصص", item.quantity ? `الكمية ${item.quantity}` : "", labelText, cleanNotes]
      .filter(Boolean).join(" — ");
  });
  const quoteWhatsApp = catalog.settings.whatsapp
    ? `https://wa.me/${catalog.settings.whatsapp}?text=${encodeURIComponent(withAttributionRef(
        ["أهلًا مطبعتي، عايز عرض سعر:", ...summaryLines, contact.destination ? `المحافظة: ${contact.destination}` : "", `التصميم: ${DESIGN_STATES.find((state) => state.id === design)?.message}.`].filter(Boolean).join("\n"),
        typeof window !== "undefined" ? storedAttributionRef() : undefined))}`
    : undefined;
  return (
    <StoreFrame catalog={catalog}>
      <div className="brief stack">
        {!catalog.requestsOpen ? (
          <section className="panel stack" role="status">
            <h1 className="page-title">اطلب عرض سعر على واتساب</h1>
            <p>ابعت مواصفاتك على واتساب وهنأكد السعر والتنفيذ معاك هناك، أو تابع عرض سعر سابق.</p>
            {catalog.settings.whatsapp
              ? <a className="button" href={`https://wa.me/${catalog.settings.whatsapp}?text=${encodeURIComponent(withAttributionRef("أهلًا مطبعتي، عايز عرض سعر لطباعة.", typeof window !== "undefined" ? storedAttributionRef() : undefined))}`} target="_blank" rel="noreferrer" onClick={() => recordWhatsAppClick({ origin: "quote", productName: items.map((item) => products.find((p) => p.id === item.product)?.name).filter(Boolean).join(" + "), choices: items.map((item) => choiceLabels(resolvedChoices(products.find((p) => p.id === item.product)), item.selectedChoices).join(" · ")).filter(Boolean).join(" | "), quantity: items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0) || undefined, notes: items.map((item) => item.notes).filter(Boolean).join(" | ") })}>اطلب عرض سعر على واتساب</a>
              : <Link className="button" href="/contact">تواصل مع مطبعتي</Link>}
            <Link className="text-link" href="/track#quotes">متابعة عروض الأسعار السابقة</Link>
          </section>
        ) : result ? (
          <section className="panel stack" role="status">
            <h1 className="page-title">استلمنا طلب التسعير</h1>
            {isPrelaunch() && <p className="notice">الطلب محفوظ لمراجعة صاحب المطبعة. تأكيد الطلب بيتم مع خدمة العملاء على واتساب، ومفيش دفع أونلاين.</p>}
            <QuoteSummary quote={result} />
            {result.items.map((item, index) => {
              const summary = (item as { choicesSummary?: string }).choicesSummary;
              return summary ? (
                <p key={index}><span className="muted">اختياراتك: </span>{summary}</p>
              ) : null;
            })}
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
                onClick={() => recordWhatsAppClick({ origin: "quote", productName: result.items.map((item) => item.title).join(" + "), choices: result.items.map((item) => `${item.title} × ${item.quantity}${(item as { choicesSummary?: string }).choicesSummary ? ` — ${(item as { choicesSummary?: string }).choicesSummary}` : ""}`).join(" | "), quantity: result.items.reduce((sum, item) => sum + item.quantity, 0), customerName: contact.name, customerPhone: contact.phone, destination: contact.destination, notes: items.map((item) => item.notes).filter(Boolean).join(" | "), orderRef: result.number })}
                href={`https://wa.me/${catalog.settings.whatsapp}?text=${encodeURIComponent([
                  `طلب عرض سعر ${result.number}`,
                  ...result.items.map((item) => {
                    const summary = (item as { choicesSummary?: string }).choicesSummary;
                    return `${item.title} × ${item.quantity}${summary ? ` — ${summary}` : ""}`;
                  }),
                  "برجاء مراجعة المواصفات والتسليم وتأكيد السعر",
                  ...(typeof window !== "undefined" && storedAttributionRef() ? [`المصدر: ${storedAttributionRef()}`] : []),
                ].join("\n"))}`}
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
            {summaryLines.some(Boolean) && (
              <section className="panel stack" aria-label="ملخص اختياراتك">
                <h2>ملخص اللي اخترته</h2>
                {summaryLines.map((line, index) => <p key={index}>{line}</p>)}
                <p className="muted">تقدر تعدّل أي حاجة تحت قبل الإرسال، أو تبعت نفس الملخص على واتساب على طول.</p>
              </section>
            )}
            <form className="stack" onSubmit={submit} noValidate>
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
                      {(() => {
                        const labels = choiceLabels(
                          resolvedChoices(products.find((p) => p.id === i.product)),
                          i.selectedChoices,
                        );
                        return labels.length ? (
                          <p><span className="muted">اختياراتك: </span>{labels.join(" · ")}</p>
                        ) : null;
                      })()}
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
                        <div className="field">
                          <span>نوع المنتج</span>
                          <ProductPicker
                            products={products}
                            categories={catalog.categories}
                            value={i.product}
                            onChange={(product) => {
                              const groups = resolvedChoices(
                                products.find((p) => p.id === product),
                              );
                              const selectedChoices = defaultSelections(groups);
                              const derived = deriveLineFields(groups, selectedChoices);
                              const patch: Partial<Item> = {
                                product,
                                selectedChoices,
                                ...(derived.quantity && {
                                  quantity: String(derived.quantity),
                                }),
                              };
                              if (carried && i.id === "first" && fields) {
                                setCarried(false);
                                const sameSize =
                                  i.width === fields.width &&
                                  i.height === fields.height;
                                change(i.id, {
                                  ...patch,
                                  ...(sameSize && { width: "", height: "" }),
                                  ...(i.notes === fields.notes && {
                                    notes: "",
                                  }),
                                });
                              } else change(i.id, patch);
                            }}
                          />
                        </div>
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
                      {(() => {
                        const groups = resolvedChoices(
                          products.find((p) => p.id === i.product),
                        ).filter((g) => !g.values.every((v) => v.quantity));
                        if (!groups.length) return null;
                        return (
                          <>
                            <p className="muted">اختياراتك للمنتج ده — تقدر تغيّرها قبل الإرسال:</p>
                            <CustomerChoices
                              groups={groups}
                              selected={i.selectedChoices}
                              onChange={(selectedChoices) => {
                                const oldSummary = choiceLabels(groups, i.selectedChoices).join(" · ");
                                const newSummary = choiceLabels(groups, selectedChoices).join(" · ");
                                const derived = deriveLineFields(groups, selectedChoices);
                                change(i.id, {
                                  selectedChoices,
                                  ...(derived.quantity && {
                                    quantity: String(derived.quantity),
                                  }),
                                  ...(oldSummary && i.notes.startsWith(oldSummary) && {
                                    notes: newSummary + i.notes.slice(oldSummary.length),
                                  }),
                                });
                              }}
                            />
                          </>
                        );
                      })()}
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
                    <DesignQuestion value={design} onChange={setDesign} />
                  </section>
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
                      المحافظة
                      <small>المحافظة بس دلوقتي عشان نقدّر التسليم. العنوان بالتفصيل هناخده على واتساب بعد ما توافق على العرض.</small>
                      <select
                        name="destination"
                        required
                        value={contact.destination}
                        onChange={(e) =>
                          setContact({
                            ...contact,
                            destination: e.target.value,
                          })
                        }
                      >
                        <option value="">اختار المحافظة</option>
                        {GOVERNORATES.map((governorate) => (
                          <option key={governorate} value={governorate}>{governorate}</option>
                        ))}
                      </select>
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
              <div className="row quote-actions">
                <button
                  type="submit"
                  className="button"
                  disabled={!!busy || overLimit}
                >
                  {busy || (review ? "إرسال طلب التسعير" : "راجع المواصفات")}
                </button>
                {quoteWhatsApp && (
                  <a className="button whatsapp" href={quoteWhatsApp} target="_blank" rel="noreferrer"
                    onClick={() => recordWhatsAppClick({ origin: "quote", productName: items.map((item) => products.find((p) => p.id === item.product)?.name).filter(Boolean).join(" + "), choices: summaryLines.join(" | "), quantity: items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0) || undefined, customerName: contact.name, customerPhone: contact.phone, destination: contact.destination, notes: [items.map((item) => item.notes).filter(Boolean).join(" | "), `التصميم: ${DESIGN_STATES.find((state) => state.id === design)?.message}`].filter(Boolean).join(" · ") })}>
                    <WhatsAppIcon size={20} /> أو ابعت على واتساب على طول
                  </a>
                )}
              </div>
            </form>
          </>
        )}
      </div>
    </StoreFrame>
  );
}
