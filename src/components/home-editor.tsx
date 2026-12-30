"use client";

import { type Ref, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowDown, ArrowUp, CircleAlert, Eye, Info, Plus, Trash2, Undo2 } from "lucide-react";
import { api, UnconfirmedResponse } from "@/lib/client";
import { printIndex } from "@/lib/discovery";
import { homeChanges } from "@/lib/home-changes";
import { homeSchema, type HomeContent } from "@/lib/home-content";
import { heroStage } from "@/lib/hero-stage";
import { sectors } from "@/lib/categories";
import type { PublicCatalog } from "@/lib/pricing";
import type { EditorGuard } from "./admin";
import { MediaPicker } from "./media-picker";
import { Artwork, Footer, Header, HomePreview } from "./v2/storefront";

type Props = {
  catalog: PublicCatalog;
  initial: HomeContent;
  draft?: HomeContent;
  previous?: HomeContent;
  version: string;
  editorGuard: Ref<EditorGuard>;
  refresh: () => Promise<void>;
};
type Section = HomeContent["order"][number];
type Action = "draft" | "publish" | "undo";
type Feedback = { text: string; field?: string; retry?: Action | "unknown"; unchanged?: boolean; error?: boolean };
type LinkField = "link" | "secondaryLink" | "announcementLink" | "promoLink";
type StringField = { [K in keyof HomeContent]-?: HomeContent[K] extends string | undefined ? K : never }[keyof HomeContent];

const sectionNames: Record<Section, string> = {
  hero: "واجهة الرئيسية", featured: "المنتجات المميزة", categories: "التصنيفات",
  promo: "العرض الترويجي", steps: "خطوات الطلب", faq: "الأسئلة الشائعة",
};
const pages = [
  ["/#products", "كل المطبوعات"], ["/quote", "طلب عرض سعر"], ["/track", "تتبّع الطلب"],
  ["/contact", "التواصل"], ["/guide", "دليل الطباعة"], ["/about", "عن المطبعة"],
  ["/policies", "سياسة الشحن والطلبات"], ["/install", "تثبيت التطبيق"], ["/en", "الدليل الإنجليزي"],
];

function move<T>(items: T[], from: number, to: number) {
  const next = [...items];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

function RowActions({ label, index, length, onMove, onRemove }: {
  label: string;
  index: number;
  length: number;
  onMove: (to: number) => void;
  onRemove?: () => void;
}) {
  function change(button: HTMLButtonElement, to: number) {
    const list = button.closest("ol");
    if (to === index) onRemove?.();
    else onMove(to);
    requestAnimationFrame(() => {
      if (!list) return;
      const row = list.children[Math.min(to, list.children.length - 1)];
      const next = row?.querySelector<HTMLButtonElement>(`[data-move="${button.dataset.move}"]:enabled`)
        || row?.querySelector<HTMLButtonElement>("button:enabled")
        || list.parentElement?.querySelector<HTMLElement>("select:enabled, [data-add]:enabled");
      next?.focus();
    });
  }
  return (
    <div className="he-row-actions">
      <button type="button" data-move="up" aria-label={`تقديم ${label}`} title="تقديم" disabled={index === 0}
        onClick={(e) => change(e.currentTarget, index - 1)}><ArrowUp size={18} aria-hidden /></button>
      <button type="button" data-move="down" aria-label={`تأخير ${label}`} title="تأخير" disabled={index === length - 1}
        onClick={(e) => change(e.currentTarget, index + 1)}><ArrowDown size={18} aria-hidden /></button>
      {onRemove && (
        <button type="button" data-move="remove" aria-label={`إزالة ${label}`} title="إزالة"
          onClick={(e) => change(e.currentTarget, index)}><Trash2 size={18} aria-hidden /></button>
      )}
    </div>
  );
}

const lists = {
  featured: { pick: "اختيار منتج", add: "إضافة منتج", limit: 12 },
  categories: { pick: "اختيار تصنيف", add: "إضافة تصنيف", limit: 50 },
  stage: { pick: "اختيار مجسم", add: "إضافة مجسم", limit: heroStage.length },
  sectors: { pick: "اختيار نشاط", add: "إضافة نشاط", limit: sectors.length },
};
function Selection({ name, choices, ids, onChange }: {
  name: keyof typeof lists;
  choices: { id: string; name: string; image?:string }[];
  ids: string[];
  onChange: (ids: string[]) => void;
}) {
  const [choice, setChoice] = useState("");
  const product = name === "featured";
  const { pick, add, limit } = lists[name];
  const available = choices.filter((item) => !ids.includes(item.id));
  const selected = available.some((item) => item.id === choice) ? choice : "";
  return (
    <div className="he-selection" data-list={name}>
      <ol className="he-list">
        {ids.map((id, index) => {
          const selectedItem = choices.find((item) => item.id === id);
          const label = selectedItem?.name;
          return (
            <li key={id} data-id={id}>
              <div className="he-item">{product && selectedItem?.image && <Artwork size="thumb" image={selectedItem.image}/>}<span>{index + 1}. {label ? <bdi>{label}</bdi> : <strong>غير متاح · <bdi>{id}</bdi></strong>}</span></div>
              <RowActions label={label || id} index={index} length={ids.length}
                onMove={(to) => onChange(move(ids, index, to))}
                onRemove={() => onChange(ids.filter((item) => item !== id))} />
            </li>
          );
        })}
      </ol>
      <div className="he-add">
        <label className="field">
          {pick} ({ids.length} من {limit})
          <select name={name} value={selected} disabled={!available.length || ids.length >= limit}
            onChange={(e) => setChoice(e.target.value)}>
            <option value="">{ids.length >= limit ? "وصلت للحد الأقصى" : available.length ? "اختار من القائمة" : "مفيش اختيارات إضافية"}</option>
            {available.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <button type="button" className="button secondary" data-add disabled={!selected || ids.length >= limit}
          onClick={(event) => {
            const list = event.currentTarget.closest(".he-selection");
            onChange([...ids, selected]);
            setChoice("");
            requestAnimationFrame(() => list?.querySelector<HTMLButtonElement>("li:last-child button:enabled")?.focus());
          }}>
          <Plus size={18} aria-hidden />{add}
        </button>
      </div>
    </div>
  );
}

// A separate viewport lets the storefront's own media queries run at the selected width.
function Preview({ catalog, value }: { catalog: PublicCatalog; value: HomeContent }) {
  const stage = useRef<HTMLDivElement>(null);
  const [body, setBody] = useState<HTMLElement>();
  const [wide, setWide] = useState(() => window.matchMedia("(min-width: 1000px)").matches);
  const [available, setAvailable] = useState(0);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setAvailable(entry.contentRect.width));
    if (stage.current) observer.observe(stage.current);
    return () => observer.disconnect();
  }, []);
  const width = wide ? 1280 : 390;
  const scale = available ? Math.min(1, available / width) : 1;
  const previewCatalog = {
    ...catalog,
    settings: {
      ...catalog.settings, home: value, banner: value.announce ? value.announcement : "",
      email: value.email, address: value.address, whatsapp: value.whatsapp,
    },
  };
  return (
    <section className="he-preview" aria-label="معاينة الرئيسية">
      <div className="he-tools">
        <button type="button" className="button secondary" aria-pressed={!wide} onClick={() => setWide(false)}>الهاتف</button>
        <button type="button" className="button secondary" aria-pressed={wide} onClick={() => setWide(true)}>شاشة واسعة</button>
        <small>معاينة الأقسام وبيانات التواصل. الروابط والبحث مش شغّالين هنا.</small>
      </div>
      <div className="he-stage" ref={stage} style={{ maxWidth: width }}>
        <iframe title="معاينة الصفحة الرئيسية" sandbox="allow-same-origin"
          srcDoc={'<!doctype html><html lang="ar" dir="rtl"><head></head><body></body></html>'}
          style={{ width, height: `${100 / scale}%`, transform: `scale(${scale})` }}
          onLoad={(event) => {
            const frame = event.currentTarget.contentDocument;
            if (!frame) return;
            document.querySelectorAll('link[rel="stylesheet"], style').forEach((node) => {
              frame.head.append(node.cloneNode(true));
            });
            setBody(frame.body);
          }} />
        {body && createPortal(
          <div onClickCapture={(e) => {
            const link = (e.target as Element).closest("a");
            if (!link) return;
            e.preventDefault();
            e.stopPropagation();
            if (link.getAttribute("href") === "#main") body.querySelector<HTMLElement>("#main")?.focus();
          }} onAuxClickCapture={(e) => e.preventDefault()} onSubmitCapture={(e) => { e.preventDefault(); e.stopPropagation(); }}>
            <Header catalog={previewCatalog} />
            <main id="main" tabIndex={-1}><HomePreview catalog={catalog} content={value} /></main>
            {!value.hidden.includes('faq') && value.faq.some(row=>row.questionEn) && <section lang="en" dir="ltr" className="container home-band"><h2>Questions on the English ordering page</h2>{value.faq.map((item,i)=>item.questionEn && <div key={i}><h3>{item.questionEn}</h3><p>{item.answerEn}</p></div>)}</section>}
            <Footer catalog={previewCatalog} />
          </div>, body,
        )}
      </div>
    </section>
  );
}

export function HomeEditor({ catalog, initial, draft, previous, version, editorGuard, refresh }: Props) {
  const source = draft || initial;
  const [value, setValue] = useState(source);
  const [beforeRestore, setBeforeRestore] = useState<HomeContent>();
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState<Action | "refresh">();
  const [feedback, setFeedback] = useState<Feedback>();
  const confirmed = useRef(false);
  const [review, setReview] = useState(false);
  const lock = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  const notice = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLElement>(null);
  const disabled = !!busy || !!feedback?.retry;
  const savedContent = JSON.stringify(source);
  const currentContent = JSON.stringify(value);
  const changed = savedContent !== currentContent;
  useImperativeHandle(editorGuard, (): EditorGuard => ({
    section: "storefront", version,
    changed: () => !confirmed.current && (
      currentContent !== savedContent ||
      !!form.current?.querySelector(".he-media progress")
    ),
  }), [version, currentContent, savedContent]);
  const products = useMemo(() => printIndex(catalog), [catalog]);
  const stageChoices = heroStage.filter((piece) => products.some((item) => item.slug === piece.slug)).map((piece) => ({ id: piece.slug, name: piece.label }));
  const destinations = useMemo(() => new Map<string, string>([
    ...pages.map(([path, label]) => [path, label] as const),
    ...catalog.categories.map((c) => [`/categories/${c.id}`, `تصنيف · ${c.name}`] as const),
    ...products.map((p) => [`/products/${p.slug}`, `منتج · ${p.name}`] as const),
  ]), [catalog.categories, products]);
  const linkOptions = useMemo(() => Array.from(destinations, ([path, text]) => (
    <option key={path} value={path}>{text}</option>
  )), [destinations]);

  function edit(patch: Partial<HomeContent>) {
    if (lock.current || disabled) return;
    setFeedback(undefined);
    setReview(false);
    // Something new was typed, so the edits taken back earlier stay back.
    setBeforeRestore(undefined);
    setValue((current) => ({ ...current, ...patch }));
  }

  function report(result: Feedback) {
    setFeedback(result);
    if (result.field) setPreview(false);
    requestAnimationFrame(() => {
      const target = result.field && form.current?.querySelector<HTMLElement>(`[name="${result.field}"]`);
      if (!target) return notice.current?.focus();
      const panel = target.closest("details");
      if (panel) panel.open = true;
      target.focus();
    });
  }

  function mediaReady(restoring = false) {
    const issue = form.current?.querySelector(".he-media progress")
      || (!restoring && form.current?.querySelector('.he-media [role="alert"]'));
    if (!issue) return true;
    const panel = issue.closest("details");
    if (panel) panel.open = true;
    report({ error: true, text: issue.matches("progress")
      ? "استنى لحد ما يخلص رفع الصورة أو اختار إلغاء الرفع."
      : "الصورة ما اترفعتش. جرّب تاني أو اخفي رسالة الصورة عشان تكمّل بالاختيار الحالي." });
    requestAnimationFrame(() => issue.parentElement?.querySelector("button")?.focus());
    return false;
  }

  function validate(action?: Action) {
    if (!mediaReady()) return false;
    const result = homeSchema.safeParse(value);
    if (!result.success) {
      const field = result.error.issues[0].path.join(".");
      const messages: Record<string, string> = {
        whatsapp: "اكتب رقم واتساب من 12 رقم يبدأ بـ 20، من غير مسافات أو علامة زائد.",
        email: "راجع صيغة البريد الإلكتروني أو سيب الخانة فاضية.",
        social: "استخدم رابط صفحة على فيسبوك أو إنستجرام أو لينكدإن يبدأ بـ https:// من غير إضافات تتبّع.",
      };
      report({ error: true, field, text: field.endsWith('answerEn') ? 'كمّل السؤال والإجابة بالإنجليزية أو سيب الاتنين فاضيين.' : messages[field] || "كمّل الحقل المطلوب وراجع طول النص قبل المتابعة." });
      return false;
    }
    if (action !== "publish") return true;
    if (!value.hidden.includes("promo") && !result.data.promoTitle) {
      report({ error: true, field: "promoTitle", text: "اكتب عنوان العرض أو اخفي القسم قبل النشر." });
      return false;
    }
    for (const field of ["link", "secondaryLink", "announcementLink", "promoLink"] as const) {
      if (value[field] && !destinations.has(value[field])) {
        report({ error: true, field, text: "الرابط ده مبقاش متاح. اختار وجهة من القائمة." });
        return false;
      }
    }
    for (const field of ["featured", "categories"] as const) {
      const choices = field === "featured" ? products : catalog.categories;
      const missing = value[field].find((id) => !choices.some((item) => item.id === id));
      if (missing) {
        setPreview(false);
        const button = form.current?.querySelector<HTMLButtonElement>(`[data-list="${field}"] [data-id="${missing}"] [data-move="remove"]`);
        const panel = button?.closest("details");
        if (panel) panel.open = true;
        report({ error: true, text: `شيل العنصر غير المتاح من قائمة ${sectionNames[field]} قبل المتابعة.` });
        requestAnimationFrame(() => button?.focus());
        return false;
      }
    }
    return true;
  }

  // A confirmed write stays locked until the parent supplies the new keyed editor.
  async function reload(outcome: Action | "unknown", unchanged = false) {
    if (lock.current) return;
    lock.current = true;
    setBusy("refresh");
    const saved = outcome === "publish" ? "اتنشرت التغييرات." : outcome === "undo" ? "رجعت النسخة اللي قبلها للعميل." : "اتحفظت المسودة.";
    const parent = form.current?.closest(".home-editor")?.parentElement;
    try {
      await refresh();
      if (outcome === "unknown") report({ text: "اتحدّثت البيانات. راجع النسخة قبل ما تحفظ تاني." });
      else if (unchanged) {
        setValue(source);
        setBeforeRestore(undefined);
        confirmed.current = false;
        report({ text: saved });
      } else {
        report({ text: `${saved} في انتظار النسخة المحدّثة.`, retry: outcome });
      }
      requestAnimationFrame(() => {
        if (!form.current) parent?.querySelector<HTMLElement>(".home-editor .he-head p")?.focus();
      });
    } catch {
      report({ error: true, retry: outcome, unchanged, text: outcome === "unknown"
        ? "تعذّر التأكد من النتيجة. حدّث البيانات وراجع النسخة قبل أي إرسال جديد."
        : `${saved} تعذّر تحديث البيانات. أعد التحديث من غير ما تبعت التغييرات تاني.` });
    } finally {
      lock.current = false;
      setBusy(undefined);
    }
  }

  async function save(action: Action) {
    if (lock.current || disabled || (action !== "undo" && !validate(action))) return;
    setReview(false);
    lock.current = true;
    setBusy(action);
    setFeedback(undefined);
    let saved: { version: string };
    try {
      saved = await api<{ version: string }>("admin/home", action === "undo" ? { action, version } : { action, value, version }, "PATCH");
      if (!saved?.version || typeof saved.version !== "string") throw new UnconfirmedResponse();
    } catch (error) {
      lock.current = false;
      setBusy(undefined);
      if (error instanceof UnconfirmedResponse) {
        report({ error: true, retry: "unknown", text: "النتيجة مش مؤكدة. حدّث البيانات وراجع النسخة قبل ما تبعت تاني." });
      } else {
        report({ error: true, text: error instanceof Error && error.message ? error.message : "تعذّر الحفظ. راجع البيانات وحاول تاني." });
      }
      return;
    }
    lock.current = false;
    confirmed.current = true;
    await reload(action, saved.version === version);
  }

  function input(name: string, label: string, content: string, change: (text: string) => void,
    maxLength: number | undefined, options: { long?: boolean; required?: boolean; ltr?: boolean; type?: string } = {}) {
    const invalid = feedback?.field === name;
    const attrs = {
      name, value: content, maxLength, required: options.required, dir: options.ltr ? "ltr" : "auto",
      "aria-label": label, "aria-invalid": invalid, "aria-describedby": invalid ? "he-problem" : undefined,
    };
    return (
      <label className="field">
        <span>{label}{options.required && <span aria-hidden> *</span>}</span>
        {options.long
          ? <textarea {...attrs} rows={3} onChange={(e) => change(e.target.value)} />
          : <input {...attrs} type={options.type || "text"} onChange={(e) => change(e.target.value)} />}
        {invalid && <small className="he-invalid" id="he-problem">{feedback?.text}</small>}
      </label>
    );
  }

  function field(name: StringField, label: string, maxLength = 120, options?: Parameters<typeof input>[5]) {
    return input(name, label, value[name] ?? "", (text) => edit({ [name]: text }), maxLength, options);
  }

  function destination(name: LinkField, label: string) {
    const missing = value[name] !== "" && !destinations.has(value[name]);
    return (
      <label className="field">
        {label}
        <select name={name} value={value[name]} aria-invalid={missing} onChange={(e) => edit({ [name]: e.target.value })}>
          {name === "announcementLink" && <option value="">بدون رابط</option>}
          {missing && <option disabled value={value[name]}>رابط غير متاح، اختار بديل</option>}
          {linkOptions}
        </select>
        {missing && <small className="he-invalid">اختار وجهة متاحة قبل النشر.</small>}
      </label>
    );
  }

  function image(name: "heroImage" | "promoImage", label: string) {
    return (
      <div className="he-media" role="group" aria-label={label} data-field={name}>
        <strong>{label}</strong>
        <MediaPicker scope="settings" values={value[name] ? [value[name]] : []} limit={1}
          onChange={(ids) => edit({ [name]: ids[0] || "" })} />
      </div>
    );
  }

  function addRow(name: "steps" | "faq") {
    const index = value[name].length;
    if (name === "steps") edit({ steps: [...value.steps, ""] });
    else edit({ faq: [...value.faq, { question: "", answer: "" }] });
    requestAnimationFrame(() => form.current?.querySelector<HTMLInputElement>(`[name="${name}.${index}${name === "faq" ? ".question" : ""}"]`)?.focus());
  }

  function sectionContent(section: Section) {
    switch (section) {
      case "hero":
        return <>
          <div className="he-pair">
            {field("headline", "عنوان الرئيسية", 120, { required: true })}
            {field("englishHeading", "العنوان بالإنجليزية", 120, { ltr: true })}
          </div>
          {field("description", "وصف الرئيسية", 500, { long: true })}
          <div className="he-pair">
            {field("button", "نص الزر الرئيسي", 120, { required: true })}
            {destination("link", "وجهة الزر الرئيسي")}
            {field("secondary", "نص الزر الثاني", 60)}
            {destination("secondaryLink", "وجهة الزر الثاني")}
          </div>
          {image("heroImage", "صورة الواجهة")}
          <div className="he-group" role="group" aria-label="المجسمات اللي بتلف جنب العنوان">
            <strong>المجسمات اللي بتلف جنب العنوان</strong>
            {value.heroImage ? <small>مش بتظهر طول ما فيه صورة للواجهة. شيل الصورة عشان ترجع.</small>
              : <small>بتظهر بالترتيب ده، والعميل يقلّب بينها. كل واحد بيفتح منتجه بسعره.</small>}
            <Selection name="stage" choices={stageChoices} ids={value.stage ?? []} onChange={(stage) => edit({ stage: stage as HomeContent["stage"] })} />
          </div>
        </>;
      case "featured":
        return <>
          <div className="he-pair">
            {field("featuredTitle", "عنوان المنتجات المميزة", 100)}
            <label className="field">عدد المنتجات المعروضة
              <select name="count" value={value.count} onChange={(e) => edit({ count: Number(e.target.value) })}>
                {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
              </select>
            </label>
          </div>
          <small>{value.hidden.includes("featured") ? "القسم مخفي. فعّل ظهوره من ترتيب الأقسام." : `هيظهر أول ${value.count} منتجات متاحة بالترتيب. تقدر تختار لحد 12 منتج وتغيّر ترتيبهم بالأسهم.`}</small>
          <Selection name="featured" choices={products} ids={value.featured} onChange={(featured) => edit({ featured })} />
          <div className="he-group" role="group" aria-label="بتطبع لمين">
            {field("sectorsTitle", "عنوان «بتطبع لمين» تحت المنتجات", 100)}
            <small>كل نشاط بيفتح المنتجات اللي تناسبه. لو شيلتهم كلهم الجزء ده بيختفي.</small>
            <Selection name="sectors" choices={sectors} ids={value.sectors ?? []} onChange={(next) => edit({ sectors: next })} />
          </div>
        </>;
      case "categories":
        return <>
          {field("categoryTitle", "عنوان التصنيفات", 120, { required: true })}
          {!value.categories.length && <small>من غير اختيار، كل التصنيفات بتظهر لوحدها حتى الجديد.</small>}
          <Selection name="categories" choices={catalog.categories} ids={value.categories} onChange={(categories) => edit({ categories })} />
        </>;
      case "promo":
        return <>
          <div className="he-pair">
            {field("promoTitle", "عنوان العرض")}
            {destination("promoLink", "وجهة العرض")}
          </div>
          {field("promoText", "نص العرض", 500, { long: true })}
          {image("promoImage", "صورة العرض")}
        </>;
      case "steps":
        return <>
          {field("stepsTitle", "عنوان خطوات الطلب", 120, { required: true })}
          <ol className="he-list he-repeat" data-list="steps">
            {value.steps.map((step, i) => (
              <li key={i}>
                {input(`steps.${i}`, `الخطوة ${i + 1}`, step,
                  (text) => edit({ steps: value.steps.map((item, j) => j === i ? text : item) }), 120, { required: true })}
                <RowActions label={`الخطوة ${i + 1}`} index={i} length={value.steps.length}
                  onMove={(to) => edit({ steps: move(value.steps, i, to) })}
                  onRemove={() => edit({ steps: value.steps.filter((_, j) => i !== j) })} />
              </li>
            ))}
          </ol>
          <button type="button" data-add className="button secondary" disabled={value.steps.length >= 6} onClick={() => addRow("steps")}>
            <Plus aria-hidden size={18} />إضافة خطوة ({value.steps.length} من 6)
          </button>
        </>;
      case "faq":
        return <>
          {field("faqTitle", "عنوان الأسئلة الشائعة", 120, { required: true })}
          <ol className="he-list he-repeat" data-list="faq">
            {value.faq.map((item, i) => {
              function update(change: Partial<typeof item>) {
                edit({ faq: value.faq.map((entry, j) => j === i ? { ...entry, ...change, auto: undefined } : entry) });
              }
              return (
                <li key={i}>
                  <div className="he-fields">
                    {input(`faq.${i}.question`, `السؤال ${i + 1}`, item.question, (question) => update({ question }), 120, { required: true })}
                    {input(`faq.${i}.answer`, `الإجابة ${i + 1}`, item.answer, (answer) => update({ answer }), 500, { long: true, required: true })}
                    {item.auto && <small>دي إجابة الموقع، وبتتحدّث لوحدها مع الأسعار وطريقة الدفع. لو عدّلتها هتثبت على كلامك.</small>}
                    <details><summary>ترجمة اختيارية لدليل الطلب بالإنجليزية</summary>
                      {input(`faq.${i}.questionEn`, `السؤال بالإنجليزية ${i + 1}`, item.questionEn||'', (questionEn)=>update({questionEn}),120,{ltr:true})}
                      {input(`faq.${i}.answerEn`, `الإجابة بالإنجليزية ${i + 1}`, item.answerEn||'', (answerEn)=>update({answerEn}),500,{long:true,ltr:true})}
                    </details>
                  </div>
                  <RowActions label={`السؤال ${i + 1}`} index={i} length={value.faq.length}
                    onMove={(to) => edit({ faq: move(value.faq, i, to) })}
                    onRemove={() => edit({ faq: value.faq.filter((_, j) => i !== j) })} />
                </li>
              );
            })}
          </ol>
          <button type="button" data-add className="button secondary" disabled={value.faq.length >= 10} onClick={() => addRow("faq")}>
            <Plus aria-hidden size={18} />إضافة سؤال ({value.faq.length} من 10)
          </button>
        </>;
    }
  }

  // What the customer sees right now: the published home content, or —
  // when nothing was ever published from this editor — the storefront's
  // built-in defaults. `initial` is only the published copy when
  // catalog.settings.home exists; otherwise it is a synthesized starting
  // point and must never be labelled «النسخة المنشورة».
  const publishedExists = Boolean(catalog.settings.home);
  const editingDraft = Boolean(draft);
  const names = useMemo(() => ({
    products: new Map(products.map((item) => [item.id, item.name])),
    categories: new Map(catalog.categories.map((item) => [item.id, item.name])),
    sectors: new Map(sectors.map((item) => [item.id, item.name])),
    stage: new Map(heroStage.map((item) => [item.slug as string, item.label as string])),
    pages: destinations, sections: sectionNames,
  }), [products, catalog.categories, destinations]);
  const changes = useMemo(() => homeChanges(initial, value, names), [initial, value, names]);
  const versionLabel = changed
    ? "تعديلات غير محفوظة — العميل لسه شايف النسخة المنشورة"
    : editingDraft
      ? "بتعدّل مسودة محفوظة — مش ظاهرة للعميل"
      : publishedExists
        ? "النسخة المنشورة — ده اللي العميل شايفه دلوقتي"
        : "النسخة الأصلية: ده اللي العميل شايفه دلوقتي";

  return (
    <section className="home-editor" dir="rtl" aria-label="تحرير الرئيسية">
      <div className="he-head">
        <div>
          <h2>محتوى الصفحة الرئيسية</h2>
          <p role="status" tabIndex={-1}>{versionLabel}</p>
        </div>
        <div className="he-tools">
          <button type="button" className="button secondary" data-action="preview" disabled={disabled}
            aria-expanded={preview} onClick={() => {
              if (preview || validate()) setPreview(!preview);
            }}>
            <Eye size={18} aria-hidden />{preview ? "العودة للتعديل" : "معاينة الرئيسية"}
          </button>
          {previous && !preview && !changed && !editingDraft && (
            <button type="button" className="he-undo" data-action="undo" disabled={disabled} onClick={() => void save("undo")}>
              <Undo2 size={18} aria-hidden />تراجع عن آخر نشر
            </button>
          )}
          {(changed || beforeRestore) && !preview && (
            <button type="button" className="he-undo" data-action="reset" disabled={disabled} onClick={() => {
              if (!mediaReady(true)) return;
              setValue(beforeRestore ?? source);
              setBeforeRestore(beforeRestore ? undefined : value);
              report({ text: beforeRestore ? "رجعنا تعديلاتك." : "رجعنا زي آخر حفظ." });
            }}>
              <Undo2 size={18} aria-hidden />{beforeRestore ? "رجّع تعديلاتي" : "الغي تعديلاتي"}
            </button>
          )}
        </div>
      </div>
      <div className="he-feedback notice" role="note" aria-label="حالة النسخة">
        <Info size={20} aria-hidden />
        <span>
          {editingDraft
            ? "دي مسودة محفوظة، والعميل لسه شايف النسخة المنشورة."
            : publishedExists
              ? "دي النسخة المنشورة اللي العميل شايفها. "
              : "ده اللي العميل شايفه دلوقتي بالظبط. "}
          {" "}الحفظ مش بينشر. النشر زرار لوحده تحت.
        </span>
      </div>
      {feedback && (
        <div className={`he-feedback ${feedback.error ? "error" : "notice"}`} ref={notice}
          tabIndex={-1} role={feedback.error ? "alert" : "status"}>
          {feedback.error ? <CircleAlert size={20} aria-hidden /> : <Info size={20} aria-hidden />}
          <span>{feedback.text}</span>
          {feedback.retry && (
            <button type="button" data-action="refresh" disabled={!!busy} className="button secondary"
              onClick={() => feedback.retry && void reload(feedback.retry, feedback.unchanged)}>إعادة التحديث</button>
          )}
        </div>
      )}
      {preview && <Preview catalog={catalog} value={value} />}
      <form ref={form} hidden={preview} onSubmit={(event) => event.preventDefault()} noValidate>
        <fieldset className="he-sheet" disabled={disabled}>
          <legend className="sr-only">أقسام الصفحة الرئيسية</legend>
          <details data-section="order">
            <summary>ترتيب الأقسام وظهورها</summary>
            <p>حدّد الأقسام اللي تظهر للعميل. استخدم الأسهم لتغيير الترتيب.</p>
            <ol className="he-list" data-list="order">
              {value.order.map((section, index) => (
                <li key={section} data-id={section}>
                  <label className="he-check">
                    <input type="checkbox" name="visible" value={section} checked={!value.hidden.includes(section)}
                      onChange={(e) => edit({ hidden: e.target.checked
                        ? value.hidden.filter((item) => item !== section) : [...value.hidden, section] })} />
                    {index + 1}. {sectionNames[section]}
                  </label>
                  <RowActions index={index} label={sectionNames[section]} length={value.order.length}
                    onMove={(to) => edit({ order: move(value.order, index, to) })} />
                </li>
              ))}
            </ol>
          </details>
          <details data-section="announcement">
            <summary>الشريط العلوي <small>{value.announce ? "ظاهر" : "مخفي"}</small></summary>
            <div className="he-fields">
              <label className="he-check">
                <input type="checkbox" name="announce" checked={value.announce} onChange={(e) => edit({ announce: e.target.checked })} />
                إظهار الشريط العلوي
              </label>
              <div className="he-pair">
                {field("announcement", "نص الشريط", 200)}
                {field("announcementEn", "نص الشريط بالإنجليزية", 200, { ltr: true })}
              </div>
              {destination("announcementLink", "رابط الشريط")}
            </div>
          </details>
          {value.order.map((section) => (
            <details key={section} data-section={section} open={section === "hero"}>
              <summary>{sectionNames[section]} {value.hidden.includes(section) && <small>مخفي</small>}</summary>
              <div className="he-fields">{sectionContent(section)}</div>
            </details>
          ))}
          <details data-section="footer">
            <summary>أسفل الصفحة وبيانات التواصل</summary>
            <div className="he-fields">
              {field("footer", "نص أسفل الصفحة", 500, { long: true })}
              <div className="he-pair">
                {input("whatsapp", "رقم واتساب", value.whatsapp, (text) => edit({
                  whatsapp: text.replace(/[٠-٩]/g, (n) => String(n.charCodeAt(0) - 1632)),
                }), undefined, { ltr: true, type: "tel" })}
                {input("email", "البريد الإلكتروني", value.email, (email) => edit({ email }), undefined, { ltr: true, type: "email" })}
              </div>
              <small>رقم واتساب يبدأ بـ <bdi dir="ltr">20</bdi> وبعده 10 أرقام، من غير مسافات.</small>
              {field("social", "رابط صفحة التواصل الاجتماعي", 160, { ltr: true, type: "url" })}
              <small>فيسبوك أو إنستجرام أو لينكدإن. ابدأ الرابط بـ <bdi dir="ltr">https://</bdi></small>
              {field("address", "عنوان المطبعة", 300, { long: true })}
            </div>
          </details>
        </fieldset>
      </form>
      {review && (
        <section className="he-review panel" aria-label="اللي هيتغيّر للعميل" ref={list} tabIndex={-1}>
          <h3>{changes.length ? "ده اللي هيتغيّر للعميل" : "مفيش فرق عن اللي العميل شايفه دلوقتي"}</h3>
          {!!changes.length && <div className="admin-table-wrap"><table className="admin-table">
            <thead><tr><th>الحاجة</th><th>دلوقتي</th><th>بعد النشر</th></tr></thead>
            <tbody>{changes.map((change, i) => (
              <tr key={i}><td data-label="الحاجة"><strong>{change.what}</strong></td><td data-label="دلوقتي">{change.before}</td><td data-label="بعد النشر">{change.after}</td></tr>
            ))}</tbody>
          </table></div>}
          <div className="he-tools">
            <button type="button" className="button" data-action="confirm-publish" disabled={disabled} onClick={() => void save("publish")}>انشرها للعميل</button>
            <button type="button" className="button secondary" onClick={() => setReview(false)}>كمّل تعديل</button>
          </div>
        </section>
      )}
      <div className="he-publish" aria-busy={!!busy}>
        <p role="status">{busy === "draft" ? "بنحفظ المسودة…" : busy === "publish" ? "بننشر التغييرات…" : busy === "undo" ? "بنرجّع النسخة اللي قبلها…"
          : busy === "refresh" ? "بنحدّث البيانات…" : "المسودة للفريق بس. النشر بيغيّر الصفحة اللي بيشوفها العميل."}</p>
        <div className="he-tools">
          <button type="button" className="button secondary" data-action="draft" disabled={disabled}
            onClick={() => void save("draft")}>حفظ المسودة</button>
          <button type="button" className="button" data-action="publish" disabled={disabled}
            onClick={() => { if (validate("publish")) { setPreview(false); setReview(true); requestAnimationFrame(() => list.current?.focus()); } }}>نشر التغييرات</button>
        </div>
      </div>
    </section>
  );
}
