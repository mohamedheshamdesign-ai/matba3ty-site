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
import { CopyButton } from "./tracking";
import { privateLink } from "@/lib/private-link";
import { type Quote, QuoteSummary } from "./quote-summary";
import { withAttributionRef, storedAttributionRef } from "@/lib/attribution";
import type { WhatsAppLeadClick } from "@/lib/record-whatsapp";
import { serverHint, track } from "@/lib/tracking/track";
import { whatsappUrl } from "@/lib/whatsapp-order";
import { WhatsAppLeadLink } from "./whatsapp-lead-link";
import {
  resolvedChoices, openingSelections, normalizeSelections,
  choiceLabels, deriveLineFields, type SelectedChoice,
} from "./options";
import { CustomerChoices, DesignQuestion, DESIGN_STATES, type DesignStateId } from "./v2/choices";
import { searchCatalog } from "@/lib/discovery";
import { GOVERNORATES } from "@/lib/governorates";

type Attachment = { id: string; name: string };
/** The picked choices without the quantity: this form asks for its own, and
 * showing both would give the customer two different numbers. */
const specLabels = (product: unknown, selected: SelectedChoice[] | undefined) =>
  choiceLabels(resolvedChoices(product).filter((group) => !group.values.every((value) => value.quantity)), selected);

/** Customers measure in centimetres; the record keeps millimetres. */
const toCm = (mm: string) => (mm ? String(Number(mm) / 10) : "");
const toMm = (cm: string) => (cm ? Math.round(Number(cm) * 100) / 10 : undefined);

/** `width` and `height` hold what the customer typed, in centimetres. */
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


/** The first field that stops the review, in the order they are on the page. */
function firstProblem(items: Item[], contact: { name: string; phone: string; destination: string }) {
  for (const { id, product, quantity, width, height, notes } of items) {
    if (!Number.isInteger(Number(quantity)) || Number(quantity) < 1 || Number(quantity) > 10_000_000)
      return { field: `${id}-quantity`, message: "اكتب الكمية رقم صحيح، من 1 وطالع." };
    if (!!width !== !!height)
      return { field: `${id}-${width ? "height" : "width"}`, message: "اكتب العرض والارتفاع مع بعض بالسنتيمتر، أو سيب الاتنين فاضيين." };
    for (const side of ["width", "height"] as const) {
      const value = Number({ width, height }[side] || 1);
      if (!(value >= 0.1 && value <= 10_000)) return { field: `${id}-${side}`, message: "المقاس من 0.1 لحد 10000 سم." };
    }
    if (!product && !notes.trim()) return { field: `${id}-notes`, message: "اكتب عايز تطبع إيه، أو اختار منتج من فوق." };
  }
  if (contact.name.trim().length < 2) return { field: "name", message: "اكتب اسمك." };
  if (!/^01[0125]\d{8}$/.test(contact.phone)) return { field: "phone", message: "اكتب رقم موبايل مصري من 11 رقم، يبدأ بـ 01." };
  if (!contact.destination) return { field: "destination", message: "اختار المحافظة." };
}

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
  const searching = !!term && term !== selected?.name;
  const visible = searching ? searchCatalog(products, term) : products;
  const groups = (searching ? [] : categories)
    .map((category) => ({
      category,
      items: visible.filter((product) => product.categoryId === category.id),
    }))
    .filter((group) => group.items.length);
  const ungrouped = visible.filter(
    (product) => !searching && !categories.some((category) => category.id === product.categoryId),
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
          {/* What was searched for comes first, best match on top. */}
          {searching && visible.map((product) => option(product.id, product.name))}
          {option("", searching && !visible.length ? `«${term}» مش في القايمة؟ اكتبه كطلب مخصص` : "طلب مخصص أو محتاج مساعدة")}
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
  const carriedSize = { width: toCm(fields?.width ?? ""), height: toCm(fields?.height ?? "") };
  const [items, setItems] = useState(() => {
    const first = { ...blank("first", initial), ...fields, ...carriedSize };
    if (!first.selectedChoices.length && initial) {
      const product = [...catalog.products, ...catalog.inquiries]
        .find((item) => item.id === initial);
      const groups = resolvedChoices(product);
      if (groups.length) first.selectedChoices = openingSelections(product, groups);
    }
    return [first];
  });
  const [carried, setCarried] = useState(!!fields);
  const overLimit = items.some((item) => item.notes.length > 1000);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  /** The field that stops the review, and what is wrong with it. */
  const [wrong, setWrong] = useState<{ field: string; message: string }>();
  const form = useRef<HTMLFormElement>(null);
  const [result, setResult] = useState<Quote & { token?: string }>();
  const [review, setReview] = useState(false);
  const [design, setDesign] = useState<DesignStateId>("ready");
  const [contact, setContact] = useState({
    name: "",
    phone: "",
    destination: "",
  });
  const key = useRef("");
  // An offer has its price already; this form asks for one.
  const products = [...catalog.products, ...catalog.inquiries.filter((item) => !item.offer)];
  function change(id: string, patch: Partial<Item>) {
    setWrong(undefined);
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
  }
  function editContact(patch: Partial<typeof contact>) {
    setWrong(undefined);
    setContact({ ...contact, ...patch });
  }
  const check = (field: string) => ({
    "data-field": field, "aria-invalid": wrong?.field === field || undefined,
    "aria-describedby": wrong?.field === field ? "quote-problem" : undefined,
  });
  const problemOf = (field: string) => wrong?.field === field && <small className="error" id="quote-problem" role="alert">{wrong.message}</small>;
  async function attach(item: Item, files: File[]) {
    setError("");
    if (files.length + item.files.length > 3)
      return setError("ارفع لحد 3 ملفات لكل بند.");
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
    setWrong(undefined);
    if (!review) {
      const problem = firstProblem(items, contact);
      if (problem) {
        setWrong(problem);
        const input = form.current?.querySelector<HTMLElement>(`[data-field="${problem.field}"]`);
        input?.closest("details")?.setAttribute("open", "");
        input?.focus();
        return;
      }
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
        // One request sent twice after a lost reply is one event.
        tracking: serverHint(key.current),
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
          width: toMm(i.width),
          height: toMm(i.height),
          files: i.files.map((f) => f.id),
        })),
      });
      track("quote_request", { items: items.flatMap((item) => item.product ? [{ id: item.product, quantity: 1 }] : []) }, { id: key.current });
      setResult(response);
      window.scrollTo(0, 0);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy("");
    }
  }
  const designMessage = DESIGN_STATES.find((state) => state.id === design)?.message;
  const summaryLines = items.map((item) => {
    const product = products.find((p) => p.id === item.product);
    const labelText = specLabels(product, item.selectedChoices).join(" · ");
    let cleanNotes = item.notes.trim();
    if (labelText && cleanNotes.startsWith(labelText)) cleanNotes = cleanNotes.slice(labelText.length).replace(/^[\s·—-]+/, "");
    const size = item.width && item.height ? `مقاس ${item.width} × ${item.height} سم` : "";
    return [product?.name || "طلب مخصص", item.quantity ? `الكمية ${item.quantity}` : "", size, labelText, cleanNotes]
      .filter(Boolean).join(" — ");
  });
  const whatsapp = catalog.settings.whatsapp;
  const itemNotes = items.map((item) => item.notes).filter(Boolean).join(" | ");
  const quoteLead = (): WhatsAppLeadClick => ({
    origin: "quote",
    productName: items.map((item) => products.find((p) => p.id === item.product)?.name).filter(Boolean).join(" + "),
    choices: summaryLines.join(" | "),
    quantity: items.length === 1 ? Number(items[0].quantity) || undefined : undefined,
    customerName: contact.name,
    customerPhone: contact.phone,
    destination: contact.destination,
    notes: [itemNotes, `التصميم: ${designMessage}`].filter(Boolean).join(" · "),
  });
  const sentItem = (item: Quote["items"][number]) => {
    const summary = (item as { choicesSummary?: string }).choicesSummary;
    return `${item.title} × ${item.quantity}${summary ? ` — ${summary}` : ""}`;
  };
  const quoteWhatsApp = whatsapp
    ? whatsappUrl(whatsapp, ["أهلًا مطبعتي، عايز عرض سعر:", ...summaryLines, contact.destination ? `المحافظة: ${contact.destination}` : "", `التصميم: ${designMessage}.`].filter(Boolean).join("\n"))
    : undefined;
  return (
    <StoreFrame catalog={catalog}>
      <div className="brief stack">
        {!catalog.requestsOpen ? (
          <section className="panel stack" role="status">
            <h1 className="page-title">اطلب عرض سعر على واتساب</h1>
            <p>ابعت مواصفاتك على واتساب وهنأكد السعر والتنفيذ معاك هناك، أو تابع عرض سعر سابق.</p>
            {whatsapp
              ? <WhatsAppLeadLink className="button whatsapp" href={whatsappUrl(whatsapp, "أهلًا مطبعتي، عايز عرض سعر لطباعة.")} lead={quoteLead}><WhatsAppIcon size={20} /> اطلب عرض سعر على واتساب</WhatsAppLeadLink>
              : <Link className="button" href="/contact">تواصل مع مطبعتي</Link>}
            <a className="text-link" href="/track#quotes">متابعة عروض الأسعار السابقة</a>
          </section>
        ) : result ? (
          <section className="panel stack" role="status">
            <h1 className="page-title">استلمنا طلب التسعير</h1>
            {isPrelaunch() && <p className="notice">الطلب محفوظ لمراجعة صاحب المطبعة. تأكيد الطلب بيتم مع خدمة العملاء على واتساب.</p>}
            <QuoteSummary quote={result} />
            <p>
              هنراجع إمكانية التنفيذ والتكلفة. تابع الرد في عروض الأسعار.{" "}
              {result.token ? "احتفظ بالرابط ده، بيفتح العرض من أي جهاز. ماتبعتوش لحد غيرك." : "احتفظ برقم الطلب وتابع العرض من نفس المتصفح."}
            </p>
            {result.token && (
              <p className="order-ref"><span>رابط العرض الخاص بيك</span> <CopyButton value={privateLink(window.location.origin, "quote", result.number, result.token)} label="نسخ رابط العرض" /></p>
            )}
            <StagingMessage channel="whatsapp" />
            {whatsapp && (
              <WhatsAppLeadLink
                className="button whatsapp"
                href={whatsappUrl(whatsapp, [
                  `طلب عرض سعر ${result.number}`,
                  ...result.items.map(sentItem),
                  "برجاء مراجعة المواصفات والتسليم وتأكيد السعر",
                ].join("\n"))}
                lead={{ origin: "quote", productName: result.items.map((item) => item.title).join(" + "), choices: result.items.map(sentItem).join(" | "), quantity: result.items.length === 1 ? result.items[0].quantity : undefined, customerName: contact.name, customerPhone: contact.phone, destination: contact.destination, notes: itemNotes, orderRef: result.number }}
              >
                <WhatsAppIcon size={20} /> كمّل على واتساب بملخص المواصفات
              </WhatsAppLeadLink>
            )}
            <a className="button secondary" href="/track#quotes">
              متابعة عروض الأسعار
            </a>
          </section>
        ) : (
          <>
            <div>
              <h1 className="page-title">
                {review ? "راجع طلب التسعير" : "محتاج عرض سعر؟"}
              </h1>
              <p className="muted">
                احكي لنا عايز تطبع إيه. هنراجع الخامات والكمية والتسليم قبل
                تحديد السعر. طلب السعر مش بيلزمك بالطباعة.
              </p>
            </div>
            {items.some((item) => item.product) && (
              <section className="panel stack" aria-label="ملخص اختياراتك">
                <h2>ملخص اللي اخترته</h2>
                {summaryLines.map((line, index) => <p key={index}>{line}</p>)}
                <p className="muted">تقدر تعدّل أي حاجة تحت قبل الإرسال، أو تبعت نفس الملخص على واتساب على طول.</p>
              </section>
            )}
            <form className="stack" ref={form} onSubmit={submit} noValidate>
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
                          سم
                        </p>
                      )}
                      {(() => {
                        const labels = specLabels(products.find((p) => p.id === i.product), i.selectedChoices);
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
                              const picked = products.find((p) => p.id === product);
                              const groups = resolvedChoices(picked);
                              const selectedChoices = openingSelections(picked, groups);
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
                                  i.width === carriedSize.width &&
                                  i.height === carriedSize.height;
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
                        <label className="field">
                          الكمية المطلوبة
                          <input
                            type="number"
                            inputMode="numeric"
                            name="quantity"
                            {...check(`${i.id}-quantity`)}
                            min="1"
                            max="10000000"
                            required
                            value={i.quantity}
                            onChange={(e) =>
                              change(i.id, { quantity: e.target.value })
                            }
                          />
                          {problemOf(`${i.id}-quantity`)}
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
                        <summary>مقاس خاص بالسنتيمتر (اختياري)</summary>
                        <div className="grid two">
                          {(["width", "height"] as const).map((k) => (
                            <label className="field" key={k}>
                              {k === "width" ? "العرض" : "الارتفاع"} بالسنتيمتر
                              <input
                                type="number"
                                min="0.1"
                                step="0.1"
                                max="10000"
                                name={k}
                                {...check(`${i.id}-${k}`)}
                                value={i[k]}
                                onChange={(e) =>
                                  change(i.id, { [k]: e.target.value })
                                }
                              />
                              {problemOf(`${i.id}-${k}`)}
                            </label>
                          ))}
                        </div>
                      </details>
                      <label className="field">
                        الاستخدام والمواصفات المطلوبة
                        <textarea
                          name="notes"
                          required={!i.product}
                          maxLength={i.notes.length > 1000 ? undefined : 1000}
                          {...check(`${i.id}-notes`)}
                          aria-invalid={i.notes.length > 1000 || wrong?.field === `${i.id}-notes`}
                          placeholder="مثلاً هوزّعها في معرض ومحتاج مساعدة في اختيار الورق"
                          value={i.notes}
                          onChange={(e) =>
                            change(i.id, { notes: e.target.value })
                          }
                        />
                        {problemOf(`${i.id}-notes`)}
                        {i.notes.length > 1000 && (
                          <small className="error block mt-2" role="alert">
                            اختصر المواصفات قبل المراجعة. الحد 1000 حرف. عدد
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
                          لحد 3 ملفات · كل ملف حتى 20 ميجا · PDF / AI / PSD /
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
                    <label className="field">
                      الاسم
                      <input
                        name="name"
                        {...check("name")}
                        autoComplete="name"
                        required
                        minLength={2}
                        maxLength={100}
                        value={contact.name}
                        onChange={(e) =>
                          editContact({ name: e.target.value })
                        }
                      />
                      {problemOf("name")}
                    </label>
                    <label className="field">
                      رقم الموبايل المصري
                      <input
                        name="phone"
                        {...check("phone")}
                        type="tel"
                        autoComplete="tel"
                        dir="ltr"
                        pattern="01[0125][0-9]{8}"
                        title="رقم موبايل مصري من 11 رقم"
                        required
                        value={contact.phone}
                        onChange={(e) =>
                          editContact({ phone: normalizePhone(e.target.value) })
                        }
                      />
                      {problemOf("phone")}
                    </label>
                    <label className="field">
                      المحافظة
                      <small>المحافظة بس دلوقتي عشان نقدّر التسليم. العنوان بالتفصيل هناخده على واتساب بعد ما توافق على العرض.</small>
                      <select
                        name="destination"
                        {...check("destination")}
                        required
                        value={contact.destination}
                        onChange={(e) =>
                          editContact({ destination: e.target.value })
                        }
                      >
                        <option value="">اختار المحافظة</option>
                        {GOVERNORATES.map((governorate) => (
                          <option key={governorate} value={governorate}>{governorate}</option>
                        ))}
                      </select>
                      {problemOf("destination")}
                    </label>
                  </section>
                </fieldset>
              )}
              {error && (
                <p className="error" role="alert">
                  {error}{" "}
                  {review && (
                    <a href="/track#quotes" className="text-link">
                      راجع عروض الأسعار
                    </a>
                  )}
                </p>
              )}
              <div className="row quote-actions">
                <button
                  type="submit"
                  className="button"
                  disabled={!!busy || overLimit}
                >
                  {busy || (review ? "إرسال طلب التسعير" : "راجع طلبك")}
                </button>
                {quoteWhatsApp && (
                  <WhatsAppLeadLink className="button whatsapp" href={quoteWhatsApp} lead={quoteLead}>
                    <WhatsAppIcon size={20} /> أو ابعت على واتساب على طول
                  </WhatsAppLeadLink>
                )}
              </div>
            </form>
          </>
        )}
      </div>
    </StoreFrame>
  );
}
