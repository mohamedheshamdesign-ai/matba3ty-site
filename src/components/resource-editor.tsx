"use client";

// The set-up lists (shipping, coupons, categories, paper, finishing, sizes,
// machines) and the shop details form. Short records are edited in the row;
// longer ones open on their own page. One save bar appears when something
// changed, and the rare tools (Excel, bulk percentage) stay folded.
import { useImperativeHandle, useRef, useState, type Ref, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { api, counted, egp } from "@/lib/client";
import { fieldLabels } from "@/lib/field-labels";
import { plainNumber } from "@/lib/number-input";
import { priceApprovalSummary } from "@/lib/price-approval";
import { isGovernorate, storedZones, withFee, zoneRows, type Zone } from "@/lib/shipping-zones";
import type { ShopConfig } from "@/lib/schema";
import type { Action, EditorGuard } from "./admin";
import { Editor } from "./admin-editor";
import { FinishingForm, MachineForm } from "./cost-forms";
import { ReviewForm, WorkForm } from "./proof-forms";
import { OfferForm } from "./offer-form";
import { StarterForm } from "./starter-form";
import { OFFERS_CATEGORY, sortedCategories } from "@/lib/categories";
import { isShown } from "@/lib/product-visibility";
import { isOfferId, newOfferId, offerMissing, type Offer } from "@/lib/offers";
import { starterMissing } from "@/lib/starters";
import Image from "next/image";
import { imagePath } from "@/lib/product-image";
import { readyWork, reviewMissing, WORK_MINIMUM, workMissing } from "@/lib/proof";
import { EditPage, RowMenu, type RowMenuItem } from "./row-menu";
import { ask } from "./confirm-dialog";
import { findItems } from "./search-add";

type Row = Record<string, unknown>;
export type ListSection = "categories" | "papers" | "finishing" | "sizes" | "machines" | "shipping" | "discounts" | "work" | "reviews" | "starters" | "offers";
export type ResourceSection = ListSection | "settings";

const units: Record<string, string> = { sheet: "الشيت", ream: "الرزمة", kg: "الكيلو" };
const bases: Record<string, string> = { "per-sheet": "كل شيت", "per-piece": "كل قطعة", "per-batch": "الدفعة كلها", fixed: "الشغلانة كلها" };

/** What each list says, adds and shows. `page` lists open a full page for
 * the fields that do not fit a row. Shipping has nothing to add: Egypt's
 * governorates are always listed. */
const lists: Record<ListSection, { intro: string; add?: string; saved: string; page: boolean; on?: "visible" | "enabled" | "active"; price?: string }> = {
  categories: { intro: "الترتيب هنا هو ترتيب ظهورهم في المتجر. اللي تقفله بيختفي من المتجر، ومنتجاته تفضل موجودة.", add: "تصنيف جديد", saved: "التصنيفات", page: true, on: "visible" },
  shipping: { intro: "اكتب سعر الشحن قدام المحافظات اللي بتشحن لها، وسيب الباقي فاضي.", saved: "المحافظات", page: false, on: "enabled" },
  discounts: { intro: "الكود بيقلّل سعر الطباعة بس، من غير الشحن.", add: "كود جديد", saved: "أكواد الخصم", page: false, on: "active" },
  sizes: { intro: "المقاسات بالملّي. الحساب الأوتوماتيك بيشتغل عليها.", add: "مقاس جديد", saved: "المقاسات", page: false },
  papers: { intro: "سعر شراء الورق عليك. تغييره بيغيّر أسعار المنتجات اللي سعرها بيتحسب لوحده.", add: "ورق جديد", saved: "الورق", page: true, price: "pricePerUnit" },
  finishing: { intro: "السيلوفان والقص واللزق وغيرهم، وتكلفة كل واحدة عليك.", add: "تشطيب جديد", saved: "التشطيب", page: true, price: "price" },
  work: { intro: `صور شغل حقيقي طبعته، بموافقة صاحبه. بيظهر في صفحات المنتجات و«عن مطبعتي» لما يبقى عندك ${WORK_MINIMUM} صور جاهزة.`, add: "شغل جديد", saved: "الشغل", page: true, on: "visible" },
  reviews: { intro: "كلام العملاء زي ما قالوه، بمصدره وموافقتهم. طول ما القايمة فاضية مفيش حاجة بتظهر للعميل.", add: "رأي جديد", saved: "الآراء", page: true, on: "visible" },
  starters: { intro: "بيظهروا فوق كل المطبوعات للي بيبدأ ومش عارف يطلب إيه. كل بداية بتفتح من 3 لـ 8 منتجات بالترتيب اللي تختاره.", add: "بداية جديدة", saved: "البدايات", page: true, on: "visible" },
  offers: { intro: "كل عرض باسم وسعر واحد، وجواه المنتجات بالمواصفات اللي تختارها. قسم «عروض» بيظهر للعميل أول واحد طول ما فيه عرض شغّال، ولما تقفلهم كلهم بيختفي.", add: "عرض جديد", saved: "العروض", page: true, on: "visible" },
  machines: { intro: "تكلفة الطباعة على كل ماكينة. غيّرها هنا مرة واحدة، وكل المنتجات المربوطة بيها تتحسب من جديد.", add: "ماكينة جديدة", saved: "الماكينات", page: true, price: "clickCostPerSheet" },
};
/** Fields the owner rarely touches; folded at the end of the full page. */
const rare = new Set(["id", "seoTitle", "seoDescription", "setupSheets", "runWastePct", "finishingWastePct", "group"]);
/** Handled from the row itself, so the full page does not repeat them. */
const inRow = new Set(["visible", "enabled", "active", "sortOrder"]);

const code = () => `new-${crypto.randomUUID().slice(0, 8)}`;
function blank(section: ListSection): Row {
  switch (section) {
    case "categories": return { id: code(), name: "", description: "", visible: true, sortOrder: 999, seoTitle: "", seoDescription: "", turnaroundText: "" };
    case "shipping": return {};
    case "discounts": return { code: `NEW${crypto.randomUUID().slice(0, 4).toUpperCase()}`, percent: 5, minimum: "0", expires: endOfDay(cairoDay(new Date(Date.now() + 30 * 86400000))), active: false };
    case "sizes": return { id: code(), name: "", width: 0, height: 0 };
    case "papers": return { id: code(), name: "", group: "", unit: "sheet", pricePerUnit: "0", gsm: null, sizeCm: "70x100", sheetsPerReam: null };
    case "finishing": return { id: code(), name: "", basis: "per-sheet", price: "0", setupCost: "0", minCharge: "0" };
    case "work": return { id: code(), photo: "", name: "", note: "", productId: "", permission: false, visible: true };
    case "reviews": return { id: code(), name: "", text: "", source: "", permission: false, visible: true };
    case "starters": return { id: code(), name: "", note: "", visible: true, first: [], later: [] };
    case "offers": return { id: newOfferId(), name: "", note: "", photo: "", price: "", visible: true, items: [] };
    case "machines": return { id: code(), name: "", sheetW: 0, sheetH: 0, clickCostPerSheet: "", setupCost: "", setupSheets: 0, runWastePct: 0, finishingWastePct: 0 };
  }
}

export const cairoDay = (date: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", dateStyle: "short" }).format(date);
/** The last moment that is still the same day in Cairo, summer or winter. */
export function endOfDay(day: string): string {
  for (const hour of [21, 20]) {
    const end = new Date(`${day}T${hour}:59:59.000Z`);
    if (cairoDay(end) === day) return end.toISOString();
  }
  return new Date(`${day}T12:00:00.000Z`).toISOString();
}

const titleOf = (item: Row) => String(item.name || item.code || "من غير اسم");
const pick = (item: Row, keep: (key: string) => boolean) => Object.fromEntries(Object.entries(item).filter(([key]) => keep(key)));

function Cell({ row, field, label, onSave, wide, number, unit }: {
  row: Row; field: string; label: string; onSave: (value: unknown) => void; wide?: boolean; number?: boolean; unit?: string;
}) {
  const input = (
    <input className={wide ? "cell-text" : "cell-input"} aria-label={`${label} — ${titleOf(row)}`} dir={wide ? "auto" : "ltr"}
      inputMode={wide ? undefined : "decimal"} maxLength={120} value={String(row[field] ?? "")}
      onChange={(event) => {
        const text = wide ? event.target.value : plainNumber(event.target.value);
        if (!number) return onSave(text);
        if (/^\d*$/.test(text)) onSave(Number(text));
      }} />
  );
  return unit ? <span className="pc-money">{input} {unit}</span> : input;
}

function paperPerSheet(row: Row): number | null {
  const price = Number(row.pricePerUnit);
  if (!price) return null;
  if (row.unit === "sheet") return price;
  if (row.unit === "ream") return Number(row.sheetsPerReam) > 0 ? price / Number(row.sheetsPerReam) : null;
  if (row.unit !== "kg" || !(Number(row.gsm) > 0)) return null;
  const [w, h] = String(row.sizeCm ?? "").split("x").map(Number);
  return w && h ? (price * Number(row.gsm) * (w / 100) * (h / 100)) / 1000 : null;
}

function PaperCost({ row }: { row: Row }) {
  const sheet = paperPerSheet(row);
  return (
    <p className="notice" role="status">
      {sheet !== null
        ? <>الشيت الواحد بـ <strong>{egp(sheet.toFixed(4))}</strong>، والألف شيت بـ <strong>{egp((sheet * 1000).toFixed(2))}</strong>.</>
        : !Number(row.pricePerUnit) ? "اكتب السعر عشان نحسبلك سعر الشيت."
          : "كمّل عدد الشيتات في الرزمة، أو الجرام والمقاس لو السعر بالكيلو، عشان نحسب سعر الشيت."}
    </p>
  );
}

export function ResourceEditor({ section, config, version, busy, action, ownerControls, editorGuard, openContact, openPrices, openSettings }: {
  section: ResourceSection; config: ShopConfig; version: string; busy: boolean; action: Action;
  ownerControls: boolean; editorGuard: Ref<EditorGuard>; openContact?: () => void; openPrices?: () => void; openSettings?: () => void;
}) {
  // Shipping shows every governorate and stores only the priced ones.
  const opened = () => section === "shipping" ? zoneRows(config.shipping)
    // Listed in the order the shop shows them: offers first.
    : section === "categories" ? structuredClone(sortedCategories(config.categories)) : structuredClone(config[section]);
  const stored = (current: unknown) => section === "shipping" ? storedZones(current as Zone[]) : current;
  const [value, setCurrent] = useState<unknown>(opened);
  const saved = useRef(false);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<number | null>(null);
  const table = useRef<HTMLDivElement>(null);
  const dirty = JSON.stringify(stored(value)) !== JSON.stringify(stored(opened()));
  useImperativeHandle(editorGuard, (): EditorGuard => ({ version, changed: () => !saved.current && dirty }), [version, dirty]);
  function setValue(next: unknown) {
    saved.current = false;
    setCurrent(next);
  }
  const save = () => action(async () => {
    await api("admin", { section, value: stored(value), version }, "PATCH");
    saved.current = true;
  }, "اتحفظ.");

  const saveBar = dirty && (
    <div className="save-bar">
      <strong role="status">فيه تعديلات لسه ما اتحفظتش</strong>
      <button type="button" className="button secondary" disabled={busy} onClick={async () => {
        if (!(await ask({ title: "ترجّع كل حاجة زي ما كانت؟", effect: "التعديلات اللي ما اتحفظتش هتروح.", yes: "رجّعها" }))) return;
        setValue(opened());
        setEditing(null);
      }}>إلغاء</button>
      <button type="button" className="button" data-action="save" disabled={busy} onClick={() => void save()}>{busy ? "جاري الحفظ…" : "حفظ"}</button>
    </div>
  );

  if (section === "settings")
    return (
      <form className="stack" onSubmit={(event) => { event.preventDefault(); if (dirty) void save(); }}>
        <Editor path="operating" config={config} ownerControls={ownerControls} value={value} onChange={setValue} />
        {openPrices && !config.settings.pricesVerified && priceApprovalSummary(config).blocked &&
          <p>اعتماد الأسعار مقفول لحد ما كل منتج ظاهر يبقى ليه سعر. <button type="button" className="text-link" onClick={openPrices}>وريني اللي ناقص</button></p>}
        {openContact && <p>رقم واتساب والبريد والعنوان في «شكل المتجر». <button type="button" className="text-link" onClick={openContact}>افتحه</button></p>}
        <button type="submit" hidden />
        {saveBar}
      </form>
    );

  const spec = lists[section];
  const rows = value as Row[];
  const update = (index: number, values: Row) => setValue(rows.map((row, i) => (i === index ? { ...row, ...values } : row)));
  // The offers category always leads the shop, and is run from «العروض».
  const pinned = (row: Row) => section === "categories" && row.id === OFFERS_CATEGORY;
  const move = (index: number, step: -1 | 1) => {
    const next = [...rows];
    [next[index + step], next[index]] = [next[index], next[index + step]];
    setValue(next.map((row, i) => (section === "starters" || section === "offers" ? row : { ...row, sortOrder: (i + 1) * 10 })));
  };
  const addRow = (row: Row) => {
    setValue([...rows, row]);
    setQuery("");
    if (spec.page) return setEditing(rows.length);
    requestAnimationFrame(() => table.current?.querySelector<HTMLInputElement>("tbody tr:last-child input")?.focus());
  };
  const copyRow = (row: Row) => addRow({
    ...structuredClone(row),
    ...("id" in row ? { id: isOfferId(String(row.id)) ? newOfferId() : code(), name: `${titleOf(row)} (نسخة)` } : { code: `NEW${crypto.randomUUID().slice(0, 4).toUpperCase()}` }),
  });
  const removeRow = async (index: number) => {
    if (!(await ask({ title: `تحذف «${titleOf(rows[index])}»؟`, effect: section === "offers" ? "هيختفي من المتجر. لو العرض خلص بس، اقفله وخليه عندك للموسم الجاي." : "id" in rows[index] ? "لو مربوط بمنتج مش هيتحذف لحد ما تفك الربط." : undefined, yes: "احذف", danger: true }))) return;
    setValue(rows.filter((_, i) => i !== index));
    setEditing(null);
  };

  const current = editing === null ? undefined : rows[editing];
  if (current && editing !== null)
    return (
      <EditPage title={current.name ? String(current.name) : spec.add ?? ""} backLabel="رجوع للجدول" onBack={() => setEditing(null)}>
        <form className="stack" onSubmit={(event) => { event.preventDefault(); void save(); }}>
          {section === "finishing" ? <FinishingForm row={current as never} onChange={(next) => update(editing, next)} />
            : section === "machines" ? <MachineForm row={current as never} onChange={(next) => update(editing, next)} />
            : section === "work" ? <WorkForm row={current as never} products={config.products ?? []} onChange={(next) => update(editing, next)} />
            : section === "starters" ? <StarterForm row={current as never} products={config.products ?? []} onChange={(next) => update(editing, next as unknown as Row)} />
            : section === "offers" ? <OfferForm row={current as never} config={config} onChange={(next) => update(editing, next as unknown as Row)} />
            : section === "reviews" ? <ReviewForm row={current as never} onChange={(next) => update(editing, next)} />
            : <><Editor key={editing} path="resource" config={config} ownerControls={ownerControls}
            value={pick(current, (key) => !rare.has(key) && !inRow.has(key))} onChange={(next) => update(editing, next as Row)} />
          {section === "papers" && <PaperCost row={current} />}
          <details>
            <summary>تفاصيل زيادة</summary>
            <Editor key={editing} path="resource-more" config={config} ownerControls={ownerControls}
              value={pick(current, (key) => rare.has(key))} onChange={(next) => update(editing, next as Row)} />
          </details></>}
          <button type="submit" hidden />
          {saveBar}
        </form>
      </EditPage>
    );

  const products = config.products ?? [];
  const shownIds = new Set(products.filter(isShown).map((item) => item.id));
  const productNames = (ids: unknown) => (ids as string[]).map((id) => products.find((item) => item.id === id)?.name ?? "منتج اتحذف").join("، ") || "—";
  const text = (row: Row, index: number, field: string, label: string) =>
    <Cell row={row} field={field} label={label} wide onSave={(next) => update(index, { [field]: next })} />;
  const number = (row: Row, index: number, field: string, label: string, unit?: string, whole = false) =>
    <Cell row={row} field={field} label={label} unit={unit} number={whole} onSave={(next) => update(index, { [field]: next })} />;
  const name = (row: Row, index: number) => (
    <button type="button" className="cell-link" onClick={() => setEditing(index)}>{titleOf(row)}</button>
  );
  const columns: [string, (row: Row, index: number) => ReactNode][] = {
    categories: [
      ["التصنيف", name],
      ["الوصف", (row: Row) => <small>{String(row.description || "—")}</small>],
      ["وقت التنفيذ", (row: Row) => <small>{String(row.turnaroundText || "مش مكتوب")}</small>],
    ],
    shipping: [
      ["المحافظة", (row: Row, i: number) => isGovernorate(String(row.name)) ? <strong>{String(row.name)}</strong> : text(row, i, "name", "اسم المكان")],
      ["رسوم الشحن", (row: Row, i: number) => (
        <span className="pc-money">
          <input className="cell-input" dir="ltr" inputMode="decimal" enterKeyHint="next" placeholder="—" aria-label={`رسوم الشحن — ${titleOf(row)}`} value={String(row.fee)}
            onChange={(event) => {
              const fee = plainNumber(event.target.value);
              if (/^(\d{1,8}(\.\d{0,2})?)?$/.test(fee)) update(i, withFee(row as Zone, fee));
            }}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              event.currentTarget.closest("tr")?.nextElementSibling?.querySelector<HTMLInputElement>(".cell-input")?.focus();
            }} /> {Number(row.fee) === 0 && row.fee !== "" ? "مجاني" : "ج"}
        </span>
      )],
    ],
    discounts: [
      ["الكود", (row: Row, i: number) => <input className="cell-text" dir="ltr" maxLength={30} aria-label={`الكود — ${titleOf(row)}`} value={String(row.code)}
        onChange={(event) => update(i, { code: event.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, "") })} />],
      ["الخصم", (row: Row, i: number) => number(row, i, "percent", "نسبة الخصم", "٪", true)],
      ["لو الطلب من", (row: Row, i: number) => number(row, i, "minimum", "أقل طلب", "ج")],
      ["آخر يوم", (row: Row, i: number) => <input type="date" className="cell-input cell-date" aria-label={`آخر يوم — ${titleOf(row)}`} value={cairoDay(new Date(String(row.expires)))}
        onChange={(event) => { if (event.target.value) update(i, { expires: endOfDay(event.target.value) }); }} />],
    ],
    sizes: [
      ["الاسم", (row: Row, i: number) => text(row, i, "name", "اسم المقاس")],
      ["العرض", (row: Row, i: number) => number(row, i, "width", "العرض", "مم", true)],
      ["الطول", (row: Row, i: number) => number(row, i, "height", "الطول", "مم", true)],
    ],
    papers: [
      ["الورق", name],
      ["المقاس", (row: Row) => <bdi dir="ltr">{String(row.sizeCm)}</bdi>],
      ["سعر الشراء", (row: Row, i: number) => number(row, i, "pricePerUnit", "سعر الشراء", `ج / ${units[String(row.unit)] ?? ""}`)],
    ],
    finishing: [
      ["التشطيب", name],
      ["بيتحسب على", (row: Row) => bases[String(row.basis)] ?? ""],
      ["التكلفة", (row: Row, i: number) => <>{number(row, i, "price", "التكلفة", "ج")}{Array.isArray(row.tiers) && row.tiers.length > 0 && <small className="cell-note">وأرخص من {row.tiers[0].from}</small>}</>],
    ],
    work: [
      ["الشغل", (row: Row, i: number) => <span className="proof-name">{row.photo ? <Image unoptimized src={imagePath(String(row.photo))} alt="" width={64} height={48} /> : null}{name(row, i)}</span>],
      ["الحالة", (row: Row) => <small>{workMissing(row as never) || (row.visible ? "جاهز" : "مقفول")}</small>],
    ],
    reviews: [
      ["العميل", name],
      ["الرأي", (row: Row) => <small>{String(row.text || "—")}</small>],
      ["المصدر", (row: Row) => <small>{String(row.source || "—")}</small>],
      ["الحالة", (row: Row) => <small>{reviewMissing(row as never) || (row.visible ? "ظاهر" : "مقفول")}</small>],
    ],
    starters: [
      ["البداية", name],
      ["محتاجه الأول", (row: Row) => <small>{productNames(row.first)}</small>],
      ["ممكن يستنى", (row: Row) => <small>{productNames(row.later)}</small>],
      ["الحالة", (row: Row) => <small>{starterMissing(row as never, shownIds) || (row.visible ? "ظاهرة" : "مقفولة")}</small>],
    ],
    offers: [
      ["العرض", name],
      ["جواه", (row: Row) => <small>{(row as unknown as Offer).items.map((item) => {
        const quantity = item.specs.find((spec) => spec.quantity)?.label;
        return `${products.find((product) => product.id === item.productId)?.name ?? item.name}${quantity ? ` (${quantity})` : ""}`;
      }).join("، ") || "—"}</small>],
      ["سعر العرض", (row: Row, i: number) => <span className="pc-money"><input className="cell-input" dir="ltr" inputMode="decimal" placeholder="—" aria-label={`سعر العرض — ${titleOf(row)}`} value={String(row.price)}
        onChange={(event) => { const price = plainNumber(event.target.value); if (/^\d{0,8}$/.test(price)) update(i, { price }); }} /> ج</span>],
      ["الحالة", (row: Row) => <small>{offerMissing(row as unknown as Offer) || (row.visible ? "ظاهر للعميل" : "مقفول")}</small>],
    ],
    machines: [
      ["الماكينة", name],
      ["أكبر شيت", (row: Row) => <bdi dir="ltr">{String(row.sheetW)} × {String(row.sheetH)} مم</bdi>],
      ["تكلفة الطباعة", (row: Row, i: number) => row.method === "offset"
        ? <>{number(row, i, "thousandCost", "تشغيل الألف", "ج / الألف")}<small className="cell-note">+ زنكات</small></>
        : number(row, i, "clickCostPerSheet", "تكلفة الشيت", "ج")],
    ],
  }[section] as [string, (row: Row, index: number) => ReactNode][];

  const visible = new Set(findItems(rows.map((row, index) => ({ id: String(index), label: titleOf(row), note: `${row.group ?? ""} ${row.gsm ?? ""}` })), query).map((item) => Number(item.id)));
  const unpriced = spec.price ? rows.filter((row) => !(Number(row[row.method === "offset" ? "thousandCost" : spec.price!]) > 0)).length : 0;
  const open = section === "shipping" ? rows.filter((row) => row.enabled && row.fee !== "").length : 0;
  const menu = (row: Row, index: number): RowMenuItem[] => [
    ...(spec.page ? [{ label: "تعديل كامل", disabled: busy, onSelect: () => setEditing(index) }] : []),
    ...(section === "offers" && config.offers.some((offer) => offer.id === row.id && offer.visible && !offerMissing(offer)) ? [{ label: "معاينة في المتجر", href: `/products/${row.id}` }] : []),
    ...(section === "categories" || section === "starters" || section === "offers" ? [
      { label: "طلّعه لفوق", disabled: busy || index === 0 || pinned(row) || pinned(rows[index - 1]), onSelect: () => move(index, -1) },
      { label: "نزّله لتحت", disabled: busy || index === rows.length - 1 || pinned(row), onSelect: () => move(index, 1) },
    ] : []),
    ...(section === "shipping" ? [] : [{ label: "نسخ", disabled: busy, onSelect: () => copyRow(row) }]),
    { label: "حذف", danger: true, disabled: busy, onSelect: () => removeRow(index) },
  ];

  return (
    <section className="stack">
      <div className="list-head">
        <p>{spec.intro}</p>
        {spec.add && <button type="button" className="button" disabled={busy} onClick={() => addRow(blank(section))}><Plus size={18} aria-hidden />{spec.add}</button>}
        {section === "work" && rows.length > 0 && <strong role="status">{(() => {
          const ready = readyWork(rows as never).length;
          return ready < WORK_MINIMUM ? `جاهز ${ready} من ${WORK_MINIMUM}، ولسه مش ظاهر للعميل` : `${ready} جاهزين وظاهرين للعميل`;
        })()}</strong>}
        {section === "shipping" && <strong role="status">{open ? `بتشحن لـ${counted(open, "محافظة واحدة", "محافظتين", "محافظات", "محافظة")}` : "لسه مفيش محافظة ليها سعر"}</strong>}
      </div>
      {section === "shipping" && openSettings && <p>{Number(config.settings.freeShippingFrom) > 0
        ? <>الشحن مجاني لما المطبوعات توصل <bdi>{egp(config.settings.freeShippingFrom)}</bdi>. </> : "عايز الشحن يبقى مجاني من مبلغ معين؟ "}
        <button type="button" className="text-link" onClick={openSettings}>{Number(config.settings.freeShippingFrom) > 0 ? "غيّره" : "اكتبه في بيانات المتجر"}</button></p>}
      {rows.length > 8 && <label className="list-search"><span className="sr-only">بحث في {spec.saved}</span>
        <input type="search" value={query} placeholder={`ابحث في ${spec.saved}…`} onChange={(event) => setQuery(event.target.value)} /></label>}
      {unpriced > 0 && <p className="muted">{unpriced} من {rows.length} لسه من غير سعر، ومش بيدخلوا في الحساب.</p>}
      {rows.length ? (
        <div className="admin-table-wrap" ref={table}>
          <table className={`admin-table list-table${section === "shipping" ? " zone-table" : ""}`}>
            <thead><tr>{columns.map(([title]) => <th key={title}>{title}</th>)}{spec.on && <th>شغّال</th>}<th><span className="sr-only">إجراءات</span></th></tr></thead>
            <tbody>
              {rows.map((row, index) => visible.has(index) && !pinned(row) && (
                <tr key={index} data-off={(spec.on && row[spec.on] === false && row.fee !== "") || undefined}>
                  {columns.map(([title, cell]) => <td key={title} data-label={title}>{cell(row, index)}</td>)}
                  {spec.on && <td data-label="شغّال">{!(section === "shipping" && row.fee === "") && <input type="checkbox" role="switch" aria-label={`${titleOf(row)} شغّال`} checked={row[spec.on] !== false}
                    onChange={(event) => update(index, { [spec.on!]: event.target.checked })} />}</td>}
                  <td data-label="إجراءات">{!(section === "shipping" && isGovernorate(String(row.name))) && <RowMenu label={`إجراءات ${titleOf(row)}`} items={menu(row, index)} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!visible.size && <p role="status">مفيش حاجة بالاسم ده. <button type="button" className="text-link" onClick={() => setQuery("")}>امسح البحث</button></p>}
        </div>
      ) : (
        <p className="admin-empty" role="status">لسه مفيش حاجة هنا. دوس «{spec.add}» وابدأ.</p>
      )}
      {saveBar}
      {section !== "work" && section !== "reviews" && section !== "starters" && section !== "offers" && <ListTools section={section} version={version} busy={busy} dirty={dirty} action={action} ownerControls={ownerControls} count={rows.length} />}
    </section>
  );
}

/** Rare jobs, folded: raise every paper price, bring in the ready-made lists,
 * and move the section through Excel. */
function ListTools({ section, version, busy, dirty, action, ownerControls, count }: {
  section: ListSection; version: string; busy: boolean; dirty: boolean; action: Action; ownerControls: boolean; count: number;
}) {
  const [percent, setPercent] = useState("");
  const [file, setFile] = useState<File>();
  const [checking, setChecking] = useState(false);
  const [preview, setPreview] = useState<{ value: unknown; rows: number }>();
  const [problem, setProblem] = useState("");
  const step = Number(plainNumber(percent));
  async function check() {
    if (!file || checking || busy) return;
    setChecking(true);
    setPreview(undefined);
    setProblem("");
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("section", section);
      form.set("version", version);
      setPreview(await api("admin/excel", form));
    } catch (error) {
      setProblem((error as Error).message);
    } finally {
      setChecking(false);
    }
  }
  const previewRows = Array.isArray(preview?.value) ? (preview.value as Row[]) : [];
  const keys = Object.keys(previewRows[0] ?? {}).filter((key) => key !== "id" && !key.startsWith("seo")).slice(0, 6);
  return (
    <details className="list-tools">
      <summary>أدوات زيادة{section === "papers" ? ": غيّر كل الأسعار بنسبة، أو انقل من إكسل" : ": انقل من إكسل"}</summary>
      <div className="stack">
        {dirty && <p className="notice">احفظ تعديلاتك الأول، وبعدها استخدم الأدوات دي.</p>}
        {section === "papers" && (
          <form className="pp-tool" onSubmit={async (event) => {
            event.preventDefault();
            if (!step || !(await ask({
              title: `${step > 0 ? "تزوّد" : "تنقّص"} سعر كل الورق (${count} نوع) بنسبة ${Math.abs(step)}٪؟`,
              effect: "أسعار المنتجات اللي بتتحسب من الورق هتتغيّر معاه.", yes: "غيّر الأسعار",
            }))) return;
            void action(() => api("admin", { percent: step, version }), "اتغيّرت أسعار كل الورق.");
          }}>
            <label htmlFor="paper-percent">زوّد كل أسعار الورق بنسبة <small>(أو -5 تنقّص)</small></label>
            <input id="paper-percent" className="cell-input" dir="ltr" placeholder="10" value={percent} onChange={(event) => setPercent(event.target.value)} />
            <button className="button secondary" disabled={busy || dirty || !step || step < -90 || step > 500}>طبّق ٪</button>
            {!dirty && percent !== "" && (!step || step < -90 || step > 500) && <small>اكتب رقم من -90 لـ 500.</small>}
          </form>
        )}
        {(section === "papers" || section === "finishing") && ownerControls && (
          <div className="pp-tool">
            <span>ضيف أنواع الورق والتشطيب الجاهزة اللي ناقصة عندك <small>(من غير ما يغيّر أسعارك)</small></span>
            <button type="button" className="button secondary" disabled={busy || dirty}
              onClick={() => void action(() => api("admin/master-data", {}), "اتضافت الأنواع الناقصة. اكتب أسعارها.")}>ضيف الناقص</button>
          </div>
        )}
        <div className="stack">
          <p><strong>التعديل من إكسل:</strong> <a className="text-link" href="/api/v1/admin/excel">نزّل الملف</a>، عدّل ورقة <bdi dir="ltr">{section}</bdi>، وارفعه هنا. الملف بيحل محل القايمة كلها بعد موافقتك.</p>
          <div className="pp-tool">
            <input type="file" accept=".xlsx" aria-label="ملف الإكسل بعد التعديل" disabled={checking || busy} onChange={(event) => {
              setFile(event.target.files?.[0]);
              setPreview(undefined);
              setProblem("");
            }} />
            <button type="button" className="button secondary" disabled={!file || busy || checking} onClick={() => void check()}>{checking ? "بنراجع الملف…" : "راجع الملف"}</button>
          </div>
          {problem && <p className="error" role="alert">{problem}</p>}
          {preview && <>
            <p role="status">الملف فيه {preview.rows} صف. {previewRows.length > 10 && "دي أول 10:"}</p>
            <div className="admin-table-wrap"><table>
              <thead><tr>{keys.map((key) => <th key={key}>{fieldLabels[key] ?? key}</th>)}</tr></thead>
              <tbody>{previewRows.slice(0, 10).map((row, index) => <tr key={index}>{keys.map((key) => <td key={key}>{typeof row[key] === "boolean" ? (row[key] ? "أيوه" : "لأ") : String(row[key] ?? "—")}</td>)}</tr>)}</tbody>
            </table></div>
            <button type="button" className="button" disabled={busy || dirty}
              onClick={() => void action(() => api("admin", { section, value: preview.value, version }, "PATCH"), "اتحفظت بيانات الملف.")}>استخدم بيانات الملف</button>
          </>}
        </div>
      </div>
    </details>
  );
}
