import Image from "next/image";
import { type Ref, type RefObject, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import {
  ArrowLeft, ArrowRight, Calculator, Check, ChevronDown,
  FilePenLine, MessageSquare, Plus, Star,
} from "lucide-react";
import { api, egp, UnconfirmedResponse } from "@/lib/client";
import { priceApprovalSummary } from "@/lib/price-approval";
import { defaultAutoPricing, productSchema, type ShopConfig } from "@/lib/schema";
import type { EditorGuard } from "./admin";
import { Editor } from "./admin-editor";
import { RowMenu, EditPage } from "./row-menu";
import { MediaPicker } from "./media-picker";
import { imagePath, isBundledImage, productImage } from "@/lib/product-image";
import { ProductChoicesEditor, productChoiceSummary } from "./customer-choices-editor";
import { bundledVideos, MAX_VIDEO_BYTES } from "@/lib/product-video";

type Product = ShopConfig["products"][number];
type ManagerProps = {
  config: ShopConfig;
  version: string;
  editorGuard: Ref<EditorGuard>;
  refresh: () => Promise<void>;
  featured: string[];
};
type Save = (products: Product[], message: string) => Promise<void>;
type Session = { initial: Product; original?: Product; version: string };
type Feedback = { text: string; error?: boolean; retry?: "saved" | "unknown" };

const modes = {
  draft: { label: "مسودة", hint: "مخفي من المتجر. تقدر تعدّله وتنشره بعدين.", icon: FilePenLine },
  inquiry: { label: "طلب عرض سعر", hint: "شغل خاص: العميل يبعت المواصفات والسعر يتأكد معاه على واتساب.", icon: MessageSquare },
  detailed: { label: "سعر مفصل", hint: "منتج قياسي ظاهر باختياراته وأسعار تركيباته، لسه مش مفتوح للطلب.", icon: Calculator },
  instant: { label: "بيع فوري", hint: "العميل يختار التركيبة ويشوف سعرها ويطلب على طول.", icon: Calculator },
};
const steps = ["المنتج والصور", "اختيارات العميل", "التسعير والنشر"];

function mode(product: Product) {
  // A quote-mode product is browsable as a quote request even if the legacy
  // inquiries flag was never set, so it never reads as a hidden draft.
  if (product.active) return "instant";
  if (!product.inquiries) return "draft";
  return product.saleMode === "quote" ? "inquiry" : "detailed";
}

function newProduct(config: ShopConfig): Product {
  const id = `product-${crypto.randomUUID().slice(0, 8)}`;
  return {
    id, slug: id, name: "", description: "", image: "", gallery: [],
    categoryId: config.categories[0].id, otherCategories: [],
    color: "#fafbfe", artwork: "cards", active: false, inquiries: false,
    saleMode: "detailed", customerChoices: [], customerChoicesInitialized: false, priceMatrixGroupIds: [], combinationPrices: [],
    pricingMode: "auto", autoPricing: { ...defaultAutoPricing(), sharedSheet: true }, startingPrice: "", startingPriceUnit: "", seededPrice: false, turnaroundText: "",
    colors: [], turnaround: [], packs: [],
    listed: false,
    machineId: config.machines[0]?.id || "", sizeIds: [], paperIds: [], finishingIds: [],
    sides: [1], quantities: [1], overheadPct: 0, priceBreaks: [],
    pricing: { method: "markup", markupPct: 0 },
  };
}


/** Owner product-motion field: bundled illustrative loop by default;
 * upload a replacement (MP4/WebM, <=1MB), set poster/alt, or disable. */
function ProductVideoField({ product, update }: {
  product: Product;
  update: (patch: Partial<Product>) => void;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const video = product.video ?? { src: "", poster: "", alt: "", enabled: true };
  const bundled = bundledVideos[product.id] ?? bundledVideos[product.slug];
  const set = (patch: Partial<typeof video>) => update({ video: { ...video, ...patch } });
  async function upload(file: File) {
    setError("");
    if (!["video/mp4", "video/webm"].includes(file.type))
      return setError("اختار فيديو MP4 أو WebM.");
    if (file.size > MAX_VIDEO_BYTES)
      return setError("الفيديو أكبر من ١ ميجابايت. اختار Loop قصير مضغوط.");
    setBusy(true);
    try {
      const params = new URLSearchParams({ scope: "catalog", slug: product.slug, name: product.name });
      const response = await fetch(`/api/v1/admin/media?${params}`, {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "تعذّر رفع الفيديو.");
      set({ src: result.url, alt: video.alt || result.alt || "", enabled: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذّر رفع الفيديو.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <fieldset className="pm-video">
      <legend>فيديو المنتج</legend>
      <p>
        {video.src
          ? "في فيديو مرفوع منك هيظهر في صفحة المنتج."
          : bundled
            ? "في فيديو توضيحي جاهز للمنتج ده هيظهر في صفحته. ارفع فيديو من عندك لو عايز تبدّله."
            : "مفيش فيديو للمنتج ده. ارفع Loop قصير لو عايز يظهر في صفحته."}
      </p>
      <label className="field">
        <input type="checkbox" checked={video.enabled !== false}
          onChange={(e) => set({ enabled: e.target.checked })} />
        إظهار فيديو المنتج في صفحته
      </label>
      <label className="field">رفع أو استبدال الفيديو (MP4 أو WebM، لحد ١ ميجابايت)
        <input type="file" accept="video/mp4,video/webm" disabled={busy}
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); }} />
      </label>
      {busy && <p role="status">بيترفع…</p>}
      {error && <p role="alert">{error}</p>}
      {video.src && (
        <>
          <video src={video.src} poster={video.poster || undefined} muted loop playsInline controls
            style={{ width: "100%", maxWidth: 360, borderRadius: 12 }} />
          <button type="button" className="button secondary" onClick={() => set({ src: "", poster: "" })}>
            حذف الفيديو المرفوع
          </button>
        </>
      )}
      <label className="field">رابط صورة ثابتة للفيديو (اختياري)
        <input dir="ltr" value={video.poster || ""} maxLength={500}
          onChange={(e) => set({ poster: e.target.value })} />
      </label>
      <label className="field">وصف الفيديو للقارئ الصوتي
        <input value={video.alt || ""} maxLength={170}
          onChange={(e) => set({ alt: e.target.value })} />
        <small>اوصف اللي بيحصل في الفيديو، زي كارت بيتقلب وش وضهر.</small>
      </label>
    </fieldset>
  );
}

function Photo({ product, image = productImage(product.id, product.image), large = false }: {
  product: Product; image?: string; large?: boolean;
}) {
  const uploaded = !isBundledImage(image);
  return (
    <span className={large ? "pm-photo pm-large" : "pm-photo"} style={{ backgroundColor: product.color }}>
      {image ? <Image
        fill alt="" unoptimized={uploaded} sizes={large ? "(max-width: 700px) 90vw, 320px" : "64px"}
        src={imagePath(image)}
      /> : <small className="missing-photo">بدون صورة</small>}
    </span>
  );
}

function Status({ product }: { product: Product }) {
  const { label, icon: Icon } = modes[mode(product)];
  return <span className="pm-status" data-mode={mode(product)}><Icon aria-hidden size={17} />{label}</span>;
}

function confirmArchive(product: Product) {
  return window.confirm(`أرشفة «${product.name}»؟ هيختفي من المتجر ويتوقف البيع والاستفسارات. تقدر تعيد نشره من المسودات.`);
}

export function ProductManager({ config, version, editorGuard, refresh, featured }: ManagerProps) {
  const [session, setSession] = useState<Session>();
  const [filters, setFiltersState] = useState({ query: "", status: "", sort: "catalog", quick: "", category: "" });
  // Render 24 at a time: 147 full rows made the list heavy to open/scroll.
  const [visibleCount, setVisibleCount] = useState(24);
  const setFilters = (next: typeof filters) => {
    setFiltersState(next);
    setVisibleCount(24);
  };
  const [feedback, report] = useState<Feedback>();
  const [busy, setBusy] = useState(false);
  const confirmed = useRef(false);
  const lock = useRef(false);
  const notice = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (feedback) notice.current?.focus();
  }, [feedback]);

  async function reload(outcome: "saved" | "unknown", message: string) {
    confirmed.current = outcome === "saved";
    try {
      await refresh();
      if (outcome === "unknown" && session) {
        report({ text: "اتحدّثت البيانات. تعديلاتك لسه هنا. راجع نسخة المتجر قبل الحفظ مرة تانية." });
      } else {
        setSession(undefined);
        report({ text: message });
      }
    } catch {
      report({ error: true, retry: outcome, text: outcome === "saved"
        ? "تم الحفظ. تعذّر تحديث القائمة. أعد التحديث من غير ما تحفظ تاني."
        : "تعذّر تأكيد الحفظ. حدّث القائمة وراجع النتيجة قبل أي تعديل جديد." });
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function save(completeProducts: Product[], message: string) {
    if (lock.current || feedback?.retry || (session && session.version !== version)) return;
    lock.current = true;
    setBusy(true);
    report(undefined);
    try {
      await api("admin", { section: "products", value: completeProducts, version }, "PATCH");
    } catch (error) {
      lock.current = false;
      setBusy(false);
      if (error instanceof UnconfirmedResponse) {
        report({ error: true, retry: "unknown", text: "الاتصال اتقطع ومش متأكدين إن التغيير اتحفظ. حدّث القائمة وراجع المنتج قبل إعادة المحاولة." });
      } else {
        report({ error: true, text: error instanceof Error ? error.message : "تعذّر حفظ المنتجات." });
      }
      return;
    }
    await reload("saved", message);
  }

  function open(original?: Product) {
    confirmed.current = false;
    report(undefined);
    setSession({ version, original, initial: original || newProduct(config) });
  }

  function cancel() {
    report(undefined);
    setSession(undefined);
    requestAnimationFrame(() => {
      const selector = session?.original ? `[data-product-id="${session.original.id}"] [data-action="edit"]` : '[data-action="create"]';
      const trigger = list.current?.querySelector<HTMLButtonElement>(selector);
      (trigger || list.current?.querySelector<HTMLButtonElement>('[data-action="create"]'))?.focus();
    });
  }

  function duplicate(product: Product) {
    const suffix = crypto.randomUUID().slice(0, 8);
    const copy = {
      // Choices and their per-product overrides copy over; the copy starts
      // as a hidden draft, so saleMode returns to detailed until published.
      ...product, active: false, inquiries: false,
      customerChoices: structuredClone(product.customerChoices),
      customerChoicesInitialized: true, id: `product-${suffix}`,
      image: productImage(product.id, product.image),
      slug: `${product.slug.slice(0, 56)}-copy-${suffix}`,
      name: `نسخة من ${product.name}`.slice(0, 120),
    };
    void save([...config.products, copy], `اتحفظت «${copy.name}» كمسودة بكود ورابط جديدين، وبنفس اختيارات العميل.`);
  }

  function archive(product: Product) {
    if (!confirmArchive(product)) return;
    void save(config.products.map((p) => p.id === product.id ? { ...p, active: false, inquiries: false } : p),
      `تمت أرشفة «${product.name}». تقدر تلاقيه في المسودات.`);
  }

  const categories = new Map(config.categories.map((item) => [item.id, item.name]));
  // One price-state name per product, from the same summary the home
  // action card and price centre use.
  const priceSummary = priceApprovalSummary(config);
  const priceById = new Map(priceSummary.priced.map(({ product, price }) => [product.id, price]));
  const missingIds = new Set(priceSummary.missing.map(({ product }) => product.id));
  const priceState = (p: Product): { label: string; price?: number } => {
    if (!p.active && !p.inquiries) return { label: "مخفي من المتجر" };
    if (p.saleMode === "quote") return { label: "عرض سعر على واتساب" };
    if (missingIds.has(p.id) || !priceById.has(p.id)) return { label: "من غير سعر" };
    return {
      price: priceById.get(p.id),
      label: p.seededPrice && !config.settings.pricesVerified
        ? "سعر أساسي مبدئي"
        : "سعر أساسي معتمد",
    };
  };
  const hasVideo = (p: Product) =>
    Boolean(p.video?.src) || Boolean((bundledVideos as Record<string, unknown>)[p.id]);
  const query = filters.query.trim().toLowerCase();
  const results = session ? [] : config.products.filter((p) =>
    (!filters.status || filters.status === mode(p)) &&
    (!filters.category || p.categoryId === filters.category || p.otherCategories.includes(filters.category)) &&
    (!filters.quick ||
      (filters.quick === "no-price" && priceState(p).label === "من غير سعر") ||
      (filters.quick === "no-video" && !hasVideo(p)) ||
      (filters.quick === "hidden" && mode(p) === "draft") ||
      (filters.quick === "quote" && p.saleMode === "quote")) &&
    (!query || [p.name, p.englishName, p.id, p.slug, categories.get(p.categoryId),
      ...p.otherCategories.map((id) => categories.get(id))].some((s) => s?.toLowerCase().includes(query))),
  );
  if (filters.sort !== "catalog") {
    results.sort((a, b) => {
      const byName = a.name.localeCompare(b.name, "ar");
      if (filters.sort === "status") return modes[mode(a)].label.localeCompare(modes[mode(b)].label, "ar") || byName;
      return filters.sort === "desc" ? -byName : byName;
    });
  }

  return (
    <section className="product-manager" dir="rtl" aria-label="إدارة المنتجات">
      {feedback && (
        <div className={feedback.error ? "error pm-row" : "notice pm-row"} tabIndex={-1}
          role={feedback.error ? "alert" : "status"} ref={notice}>
          {feedback.text}
          {feedback.retry && <button type="button" className="button secondary" disabled={busy}
            onClick={() => {
              if (lock.current || !feedback.retry) return;
              lock.current = true;
              setBusy(true);
              void reload(feedback.retry, "اتحدّثت القائمة. راجع المنتج للتأكد من آخر تغيير.");
            }}>إعادة التحديث</button>}
        </div>
      )}
      {busy && <p role="status">جاري تحديث المنتجات…</p>}
      <fieldset className="pm-work" disabled={busy || !!feedback?.retry} aria-busy={busy}>
        {session ? (
          <ProductEditor session={session} config={config} featured={featured} stale={session.version !== version}
            editorGuard={editorGuard} confirmed={confirmed}
            save={save} cancel={cancel} busy={busy} />
        ) : (
          <div ref={list} className="pm-stack">
            <div className="pm-row pm-between">
              <h2>دليل المنتجات <bdi>({config.products.length})</bdi></h2>
              <button className="button" type="button" data-action="create" onClick={() => open()}>
                <Plus size={18} aria-hidden />إضافة منتج
              </button>
            </div>
            <div className="pm-filters">
              <label className="field">بحث في المنتجات
                <input type="search" placeholder="الاسم، الكود، الرابط أو التصنيف" value={filters.query}
                  onChange={(e) => setFilters({ ...filters, query: e.target.value })} />
              </label>
              <label className="field">حالة النشر
                <select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}>
                  <option value="">الكل</option>
                  {Object.entries(modes).map(([key, item]) => <option key={key} value={key}>{item.label}</option>)}
                </select>
              </label>
              <label className="field">التصنيف
                <select value={filters.category} onChange={(e) => setFilters({ ...filters, category: e.target.value })}>
                  <option value="">كل التصنيفات</option>
                  {config.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
              <label className="field">فلتر سريع
                <select value={filters.quick} onChange={(e) => setFilters({ ...filters, quick: e.target.value })}>
                  <option value="">الكل</option>
                  <option value="no-price">من غير سعر</option>
                  <option value="no-video">من غير فيديو</option>
                  <option value="hidden">مخفي</option>
                  <option value="quote">بعرض سعر</option>
                </select>
              </label>
              <label className="field">ترتيب حسب
                <select value={filters.sort} onChange={(e) => setFilters({ ...filters, sort: e.target.value })}>
                  <option value="catalog">ترتيب المتجر</option>
                  <option value="asc">الاسم من أ إلى ي</option>
                  <option value="desc">الاسم من ي إلى أ</option>
                  <option value="status">حالة النشر</option>
                </select>
              </label>
            </div>
            {(query || filters.status || filters.quick || filters.category) && <div className="pm-row pm-between">
              <span role="status">{results.length ? `نتائج البحث (${results.length})` : "مفيش منتجات مطابقة."}</span>
              <button className="text-link" type="button" onClick={() => setFilters({ ...filters, query: "", status: "", quick: "", category: "" })}>عرض الكل</button>
            </div>}
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead><tr><th>الصورة</th><th>المنتج</th><th>التصنيف</th><th>السعر الأساسي</th><th>حالة النشر</th><th>إجراءات</th></tr></thead>
                <tbody>
                  {results.slice(0, visibleCount).map((p) => (
                    <tr key={p.id} data-product-id={p.id}>
                      <td><Photo product={p} /></td>
                      <td>
                        <strong><bdi>{p.name}</bdi></strong>
                        <br /><small dir="ltr">{p.id}</small>
                        {featured.includes(p.id) && <><br /><small><Star size={15} aria-hidden /> مختار للرئيسية</small></>}
                        <br /><small>اختيارات العميل: {p.customerChoices.length}</small>
                      </td>
                      <td>{categories.get(p.categoryId)}</td>
                      <td>
                        <span className="pm-price-state" data-state={priceState(p).label}>
                          {priceState(p).price !== undefined
                            ? <>يبدأ من <bdi>{egp(priceState(p).price!)}</bdi><br /><small>{priceState(p).label}</small></>
                            : priceState(p).label}
                        </span>
                        {p.saleMode === "quote" && (
                          <><br /><input className="cell-input" inputMode="decimal"
                            aria-label={`سعر يبدأ من ل${p.name} بالجنيه`}
                            defaultValue={p.startingPrice}
                            placeholder="يبدأ من"
                            onBlur={(event) => {
                              const value = event.target.value.trim();
                              if (value !== p.startingPrice)
                                void save(config.products.map((item) => item.id === p.id
                                  ? { ...item, startingPrice: value, seededPrice: true } : item),
                                  `اتعدّل سعر «يبدأ من» ل${p.name} ولسه مبدئي للاعتماد.`);
                            }} /></>
                        )}
                      </td>
                      <td><Status product={p} /></td>
                      <td>
                        <RowMenu label={`إجراءات ${p.name}`} items={[
                          { label: "تعديل كامل", onSelect: () => open(p) },
                          { label: "معاينة في المتجر", href: `/products/${p.slug}` },
                          { label: "نسخ كمسودة", onSelect: () => duplicate(p) },
                          ...(mode(p) !== "draft"
                            ? [{ label: "إيقاف (أرشفة)", danger: true, onSelect: () => archive(p) }]
                            : []),
                        ]} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {results.length > visibleCount && (
              <div className="pm-row pm-between">
                <span role="status">ظاهر {visibleCount} من {results.length} منتج</span>
                <button type="button" className="button secondary"
                  onClick={() => setVisibleCount((count) => count + 24)}>
                  اعرض منتجات أكتر
                </button>
              </div>
            )}
            <ProductWorkbook key={version} version={version} save={save} />
          </div>
        )}
      </fieldset>
    </section>
  );
}

function ProductWorkbook({ version, save }: { version: string; save: Save }) {
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState<{ rows: number; value: Product[] }>();
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");

  async function inspect() {
    if (!file || checking) return;
    setChecking(true);
    setError("");
    setPreview(undefined);
    const form = new FormData();
    form.set("file", file);
    form.set("section", "products");
    form.set("version", version);
    try {
      setPreview(await api("admin/excel", form));
    } catch (error) {
      setError(error instanceof UnconfirmedResponse ? "تعذّرت المراجعة. جرّب رفع الملف تاني." : (error as Error).message);
    } finally {
      setChecking(false);
    }
  }

  return (
    <details className="pm-excel">
      <summary>نقل البيانات بـ Excel</summary>
      <div className="pm-stack">
        <p>عدّل ورقة <bdi>products</bdi> وارفع الملف للمراجعة. الاعتماد بيستبدل كل المنتجات حتى لو فيه فلتر بحث.</p>
        <a className="text-link" href="/api/v1/admin/excel">تحميل ملف Excel الحالي</a>
        <label className="field">ملف Excel
          <input type="file" accept=".xlsx" disabled={checking} onChange={(e) => {
            setFile(e.target.files?.[0]);
            setPreview(undefined);
            setError("");
          }} />
        </label>
        <button type="button" className="button secondary" disabled={!file || checking} onClick={inspect}>
          {checking ? "جاري مراجعة الملف…" : "مراجعة الاستيراد"}
        </button>
        {error && <p role="alert" className="error">{error}</p>}
        {preview && <>
          <p role="status"><bdi>{file?.name}</bdi> · {preview.rows} صف. راجع القيم قبل الاعتماد.</p>
          <pre className="json-preview" tabIndex={0} dir="ltr">{JSON.stringify(preview.value, null, 2)}</pre>
          <button type="button" className="button" onClick={() => {
            if (window.confirm("استبدال كل المنتجات ببيانات الملف؟ المنتجات غير الموجودة فيه هتتشال من القائمة."))
              void save(preview.value, "اتحفظت بيانات الاستيراد.");
          }}>اعتماد بيانات الاستيراد</button>
        </>}
      </div>
    </details>
  );
}

function reviewProduct(p: Product, config: ShopConfig, original?: Product) {
  const errors = new Map<number, string>();
  const parsed = productSchema.safeParse(p);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const field = String(issue.path[0]);
      if (["gallery", "image", "artwork", "color"].includes(field))
        errors.set(0, "راجع صورة الغلاف ولون العرض. أضف لحد ٥ صور إضافية.");
      else if (["quantities", "sides", "colors", "turnaround"].includes(field))
        errors.set(1, "حدّد الأوجه وكميات صحيحة من ١ إلى ١٠٠٠٠٠، وكل اختيار في حدود ١٢٠ حرف.");
      else if (field === "packs")
        errors.set(2, `راجع كود واسم وسعر وتكلفة الباقة رقم ${Number(issue.path[1]) + 1}.`);
      else if (["pricing", "priceBreaks", "overheadPct"].includes(field))
        errors.set(2, "راجع نسب الربح والتشغيل. بداية كل شريحة لازم تكون عدد صحيح موجب.");
      else if (field === "customerChoices" || field === "saleMode")
        errors.set(1, "راجع اختيارات العميل: كل إضافة سعر خاصة لازم تكون فاضية (يُأكد على واتساب) أو رقم بالجنيه.");
      else if (field === "seoTitle" || field === "seoDescription")
        errors.set(2, "راجع طول عنوان ووصف محركات البحث.");
      else if (field === "details") errors.set(0, "راجع تفاصيل صفحة المنتج: كل سؤال شائع محتاج سؤال وإجابة، أو احذفه.");
      else if (field === "name") errors.set(0, "اكتب اسم المنتج بالعربي.");
      else errors.set(0, "راجع بيانات المنتج. الكود والرابط يقبلوا حروف إنجليزية صغيرة وأرقام وشرطات فقط.");
    }
  }
  if (config.products.some((item) => item.id !== original?.id && (p.id === item.id || p.slug === item.slug)))
    errors.set(0, "الكود أو الرابط مستخدم لمنتج تاني. اختار قيمة مختلفة.");
  const matrixPriced = p.combinationPrices.length > 0 && p.combinationPrices.every((entry) => Number(entry.price) > 0);
  if (p.listed && !matrixPriced) {
    if ((p.active && !p.packs.length) || p.packs.some((pack) => !pack.name.trim() || Number(pack.price) <= 0))
      errors.set(2, "أضف باقة واحدة على الأقل. اكتب اسم كل باقة وسعر أكبر من صفر.");
    else if (new Set(p.packs.map((pack) => pack.id)).size !== p.packs.length)
      errors.set(2, "استخدم كود مختلف لكل باقة.");
    else if (p.active && p.packs.some((pack) => !pack.cost))
      errors.set(2, "اكتب تكلفة كل باقة قبل البيع الفوري أو اختار طلب عرض سعر في خطوة اختيارات العميل.");
  }
  for (const assignment of p.customerChoices) {
    const group = config.choiceGroups.find((item) => item.id === assignment.groupId);
    if (!group) {
      errors.set(3, "فيه مجموعة اختيارات مربوطة بالمنتج مش موجودة في المكتبة. شيلها من خطوة اختيارات العميل.");
      break;
    }
    const disabled = new Set(
      assignment.valueOverrides.filter((o) => o.enabled === false).map((o) => o.valueId),
    );
    if (group.values.every((value) => disabled.has(value.id))) {
      errors.set(1, `كل اختيارات «${group.name}» موقوفة على المنتج ده. فعّل اختيار واحد على الأقل أو شيل المجموعة.`);
      break;
    }
  }
  return errors;
}

type ProductFields = { product: Product; update: (values: Partial<Product>) => void };
/** Rich per-product detail sections shown below the order area. Every
 * field is optional: clearing a field (or deleting every FAQ) hides that
 * section on the storefront. Specs rows themselves come from the
 * customer choices in step 4, so they never drift from the real options;
 * the specs note here is only extra owner text under them. */
function ProductDetailsEditor({ product, update }: ProductFields) {
  const details = product.details ?? {
    about: "", specs: "", included: "", designRequirements: "", faqs: [],
  };
  const set = (values: Partial<typeof details>) =>
    update({ details: { ...details, ...values } });
  const fields = [
    ["about", "عن المنتج (إيه هو ولمين)", 2000, 4],
    ["specs", "ملحوظة مواصفات إضافية (اختياري)", 1000, 2],
    ["included", "إيه اللي هيوصل العميل", 1000, 2],
    ["designRequirements", "متطلبات التصميم والملف", 1500, 3],
  ] as const;
  return (
    <details data-section="product-details">
      <summary>تفاصيل صفحة المنتج (عن المنتج، المواصفات، الأسئلة الشائعة)</summary>
      <div className="pm-stack">
        <small>الأقسام دي بتظهر تحت منطقة الطلب في صفحة المنتج. سيب أي خانة فاضية عشان القسم يختفي. صفوف المواصفات نفسها بتتاخد تلقائيًا من اختيارات العميل في خطوة «اختيارات العميل».</small>
        {fields.map(([key, label, max, rows]) => (
          <label className="field" key={key}>{label}
            <textarea name={`details-${key}`} rows={rows} maxLength={max}
              value={details[key]} onChange={(e) => set({ [key]: e.target.value })} />
          </label>
        ))}
        <strong>أسئلة شائعة خاصة بالمنتج</strong>
        {details.faqs.map((faq, index) => (
          <div className="pm-stack" key={index}>
            <label className="field">السؤال {index + 1}
              <input name={`details-faq-q-${index}`} maxLength={200} value={faq.question}
                onChange={(e) => set({ faqs: details.faqs.map((item, i) =>
                  i === index ? { ...item, question: e.target.value } : item) })} />
            </label>
            <label className="field">الإجابة
              <textarea name={`details-faq-a-${index}`} rows={2} maxLength={800} value={faq.answer}
                onChange={(e) => set({ faqs: details.faqs.map((item, i) =>
                  i === index ? { ...item, answer: e.target.value } : item) })} />
            </label>
            <button type="button" className="text-link"
              onClick={() => set({ faqs: details.faqs.filter((_, i) => i !== index) })}>
              حذف السؤال ده
            </button>
          </div>
        ))}
        {details.faqs.length < 10 && (
          <button type="button" className="button secondary"
            onClick={() => set({ faqs: [...details.faqs, { question: "", answer: "" }] })}>
            إضافة سؤال شائع
          </button>
        )}
      </div>
    </details>
  );
}


function PricingFields({ product, update, switchMethod }: ProductFields & { switchMethod: () => void }) {
  const { pricing, packs } = product;
  const rate = pricing.method === "markup" ? pricing.markupPct : pricing.marginPct;

  function setPack(index: number, values: Partial<Product["packs"][number]>) {
    update({ packs: packs.map((item, i) => i === index ? { ...item, ...values } : item) });
  }

  if (product.listed) return (
    <>
      <p>اكتب السعر بالجنيه للباقة كاملة. التكلفة مطلوبة للبيع الفوري فقط. استخدم نقطة للكسور.</p>
      {packs.map((pack, index) => (
        <fieldset className="pm-pack pm-stack" key={index}>
          <legend>باقة {index + 1}</legend>
          <label className="field">اسم الباقة والمواصفات
            <input name="packName" maxLength={300} value={pack.name} onChange={(e) => setPack(index, { name: e.target.value })} />
          </label>
          <div className="pm-pair">
            <label className="field">سعر الباقة بالجنيه
              <input name="price" dir="ltr" inputMode="decimal" value={pack.price} onChange={(e) => setPack(index, { price: e.target.value })} />
            </label>
            <label className="field">تكلفة الباقة بالجنيه
              <input name="cost" dir="ltr" inputMode="decimal" value={pack.cost} onChange={(e) => setPack(index, { cost: e.target.value })} />
            </label>
          </div>
          <label className="field">كود الباقة
            <input name="packId" dir="ltr" maxLength={70} value={pack.id} onChange={(e) => setPack(index, { id: e.target.value })} />
          </label>
          <button type="button" className="text-link" onClick={() => update({ packs: packs.filter((_, i) => i !== index) })}>إزالة الباقة</button>
        </fieldset>
      ))}
      <button type="button" className="button secondary" onClick={() => update({
        packs: [...packs, { id: `pack-${crypto.randomUUID().slice(0, 8)}`, name: "", price: "", cost: "" }],
      })}><Plus aria-hidden size={18} />أضف باقة</button>
    </>
  );

  return (
    <>
      <p>المتجر بيحسب السعر من تكلفة الورق والطباعة والتشطيب ونسب التشغيل والربح. راجع النسب قبل النشر.</p>
      <label className="field">طريقة حساب الربح
        <select name="method" value={pricing.method} onChange={switchMethod}>
          <option value="markup">زيادة على التكلفة</option>
          <option value="target_margin">هامش من سعر البيع</option>
        </select>
      </label>
      <div className="pm-pair">
        <label className="field">{pricing.method === "markup" ? "زيادة على التكلفة %" : "هامش من سعر البيع %"}
          <input type="number" dir="ltr" step="any" min={0} max={pricing.method === "markup" ? 1000 : 95}
            name={pricing.method === "markup" ? "markupPct" : "marginPct"} value={Number.isFinite(rate) ? rate : ""}
            onChange={(e) => update({ pricing: pricing.method === "markup"
              ? { method: "markup", markupPct: e.target.valueAsNumber }
              : { method: "target_margin", marginPct: e.target.valueAsNumber } })} />
        </label>
        <label className="field">مصاريف تشغيل %
          <input name="overheadPct" type="number" dir="ltr" step="any" min={0} max={1000}
            value={Number.isFinite(product.overheadPct) ? product.overheadPct : ""}
            onChange={(e) => update({ overheadPct: e.target.valueAsNumber })} />
        </label>
      </div>
      {pricing.method === "markup" ? (
        <Editor name="priceBreaks" path="product-priceBreaks" value={product.priceBreaks}
          onChange={(value) => update({ priceBreaks: value as Product["priceBreaks"] })} />
      ) : <small>أقصى هامش ٩٥٪. شرائح الكمية تخص الزيادة على التكلفة وبتفضل محفوظة لو رجعت لها.</small>}
    </>
  );
}

function ProductReview({ product, config }: { product: Product; config: ShopConfig }) {
  const names = (items: { id: string; name: string }[], ids: string[]) =>
    ids.map((id) => items.find((item) => item.id === id)?.name).filter(Boolean).join("، ");
  return (
    <div className="pm-preview pm-stack" data-testid="product-preview">
      <Photo product={product} large />
      {!!product.gallery?.length && <div className="pm-row">
        {product.gallery.map((image, i) => <Photo key={`${image}-${i}`} product={product} image={image} />)}
      </div>}
      <div>
        <small>{names(config.categories, [product.categoryId, ...product.otherCategories])}</small>
        <h4><bdi>{product.name || "منتج بدون اسم"}</bdi></h4>
        {product.englishName && <bdi dir="ltr" lang="en">{product.englishName}</bdi>}
        <small><bdi dir="ltr">/products/{product.slug}</bdi></small>
      </div>
      {product.shortDescription && <strong>{product.shortDescription}</strong>}
      {product.description && <p>{product.description}</p>}
      <Status product={product} />
      <p>{modes[mode(product)].hint}</p>
      <p><strong>{product.saleMode === "quote" ? "طلب عرض سعر" : "سعر مفصل"}</strong>
        {product.saleMode === "quote"
          ? " — العميل يختار والسعر النهائي يُأكد على واتساب."
          : product.pricingMode === "auto"
            ? " — السعر بيتحسب أوتوماتيك من اختيارات العميل."
            : " — السعر الثابت اللي كتبته لكل تركيبة."}</p>
      {product.customerChoices.length ? (
        <ul className="pm-choice-summary">
          {productChoiceSummary(config, product).map((line, index) => <li key={`${index}-${line}`}>{line}</li>)}
        </ul>
      ) : <p>مفيش اختيارات عميل مربوطة بالمنتج ده.</p>}
      {product.active && !config.settings.pricesVerified && <p className="notice">الشراء خارج بيئة التجربة محتاج اعتماد أسعار المتجر.</p>}
      <dl className="pm-facts">
        <div><dt>التسعير</dt><dd>{product.saleMode === "quote" ? "طلب عرض سعر" : product.pricingMode === "auto" ? "أوتوماتيك من الاختيارات" : "سعر ثابت أكتبه بنفسي"}</dd></div>
        {!!product.colors.length && <div><dt>الألوان</dt><dd>{product.colors.join("، ")}</dd></div>}
        {!!product.turnaround.length && <div><dt>التجهيز</dt><dd>{product.turnaround.join("، ")}</dd></div>}
      </dl>
      {product.active && <small>المعاينة من غير سعر. بعد الحفظ راجع السعر الفعلي في محاكي الأسعار.</small>}
    </div>
  );
}

function ProductEditor({ session, config, stale, featured, editorGuard, confirmed, cancel, save, busy }: {
  session: Session; config: ShopConfig; stale: boolean; featured: string[];
  editorGuard: Ref<EditorGuard>; confirmed: RefObject<boolean>;
  cancel: () => void; save: Save; busy: boolean;
}) {
  const { original, initial } = session;
  const [product, setProduct] = useState(initial);
  const [step, setStep] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [alternatePricing, setAlternatePricing] = useState<Product["pricing"]>(
    initial.pricing.method === "markup" ? { method: "target_margin", marginPct: 0 } : { method: "markup", markupPct: 0 },
  );
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [step]);
  const changed = useCallback(() => initial !== product && JSON.stringify(initial) !== JSON.stringify(product), [initial, product]);
  const uploading = useCallback(() => step === 0 && !!heading.current?.parentElement?.querySelector("progress"), [step]);
  useImperativeHandle(editorGuard, (): EditorGuard => ({
    section: "products", version: session.version, changed: () => !confirmed.current && (changed() || uploading()),
  }), [session.version, confirmed, changed, uploading]);
  const reviewing = step === steps.length - 1;
  const errors = reviewing ? reviewProduct(product, config, original) : new Map<number, string>();
  const chosen = featured.includes(product.id);
  const images = [product.image, ...(product.gallery || [])].filter(Boolean);
  const category = config.categories.find((c) => c.id === product.categoryId)?.name;
  const archiving = !!original && mode(original) !== "draft" && mode(product) === "draft";

  function update(values: Partial<Product>) {
    setProduct((current) => ({ ...current, ...values }));
  }

  function submit() {
    if (!reviewing || errors.size || stale || busy) return;
    if (original && archiving && !confirmArchive(original)) return;
    // Technical mapping is derived internally from the customer choices —
    // the owner never picks paper/machine codes in the editor.
    const assignedGroups = config.choiceGroups.filter((group) =>
      product.customerChoices.some((item) => item.groupId === group.id));
    const mappedPaperIds = [...new Set(assignedGroups.flatMap((group) =>
      group.values.map((value) => value.paperId).filter(Boolean)))];
    const mappedFinishingIds = [...new Set(assignedGroups.flatMap((group) =>
      group.values.flatMap((value) => value.finishingIds)))];
    const choiceQuantities = [...new Set(assignedGroups.flatMap((group) =>
      group.values.map((value) => value.quantity).filter(Boolean) as number[]))];
    const choiceSides = [...new Set(assignedGroups.flatMap((group) =>
      group.values.map((value) => value.sides).filter(Boolean) as (1 | 2)[]))];
    const saved = {
      ...product,
      customerChoicesInitialized: true,
      sizeIds: product.sizeIds.length ? product.sizeIds : config.sizes[0] ? [config.sizes[0].id] : [],
      paperIds: product.paperIds.length ? product.paperIds
        : mappedPaperIds.length ? mappedPaperIds
        : config.papers[0] ? [config.papers[0].id] : [],
      finishingIds: product.finishingIds.length ? product.finishingIds : mappedFinishingIds,
      machineId: product.machineId || config.machines[0]?.id || "",
      sides: choiceSides.length ? choiceSides : product.sides,
      quantities: choiceQuantities.length ? choiceQuantities : product.quantities,
    };
    const products = original
      ? config.products.map((p) => p.id === original.id ? { ...saved, id: original.id } : p)
      : [...config.products, saved];
    void save(products, `اتحفظ «${product.name}» بحالة «${modes[mode(product)].label}».`);
  }

  function canLeaveStep() {
    return !uploading() || window.confirm("الصورة لسه بتترفع. إلغاء الرفع ومغادرة الخطوة؟");
  }

  function changeStep(index: number) {
    if (index !== step && canLeaveStep()) setStep(index);
  }

  function leave() {
    if (canLeaveStep() && (!changed() || window.confirm("الرجوع للقائمة من غير حفظ التعديلات؟"))) cancel();
  }

  return (
    <EditPage title={original ? `تعديل منتج: ${product.name.trim() || original.name}` : "إضافة منتج"}
      backLabel="رجوع لجدول المنتجات" onBack={leave}>
      <div className="pm-stack" data-testid="product-editor">
      <div className="pm-editor-head">
        <h2>{original ? `تعديل: ${product.name.trim() || original.name}` : "إضافة منتج"}</h2>
        <span className="pm-status">{modes[mode(product)].label}{product.seededPrice && !config.settings.pricesVerified ? " · سعر أساسي مبدئي" : ""}</span>
        <p>3 خطوات بس: المنتج والصور، اختيارات العميل، التسعير والنشر. كل خطوة مجموعات واضحة، واحفظ من آخر خطوة.</p>
      </div>
      <nav aria-label="خطوات المنتج" className="pm-steps">
        {steps.map((label, index) => (
          <button type="button" key={label} onClick={() => changeStep(index)} aria-current={step === index ? "step" : undefined}>
            <span>{index + 1}</span>{label}
          </button>
        ))}
        <progress aria-label="تقدّم خطوات المنتج" value={step + 1} max={steps.length} />
      </nav>
      {stale && <p role="alert" className="error">بيانات المتجر اتغيّرت. احتفظ بتعديلاتك وارجع للقائمة وافتح المنتج تاني لمراجعة النسخة الجديدة.</p>}
      <div className="pm-bench">
        <aside className="pm-summary" aria-label="ملخص المنتج">
          <button type="button" className="pm-expand" aria-expanded={expanded} aria-controls="pm-summary-body"
            onClick={() => setExpanded(!expanded)}>
            ملخص المنتج <Status product={product} /><ChevronDown aria-hidden size={18} />
          </button>
          <div id="pm-summary-body" className="pm-summary-body" data-expanded={expanded}>
            {!original && !product.image ? <div className="pm-empty-photo">اختار صورة الغلاف تحت</div> : <Photo product={product} large />}
            <div>
              <strong><bdi>{product.name.trim() || "منتج جديد"}</bdi></strong>
              <small>{category}</small>
              <Status product={product} />
            </div>
            <dl className="pm-facts">
              <div><dt>الصور</dt><dd>{images.length || "صورة بديلة"}</dd></div>
              <div><dt>التسعير</dt><dd>{product.saleMode === "quote" ? "طلب عرض سعر" : product.pricingMode === "auto" ? "أوتوماتيك من الاختيارات" : "سعر ثابت"}</dd></div>
              <div><dt>اختيارات العميل</dt><dd>{product.customerChoices.length} مجموعة</dd></div>
            </dl>
          </div>
        </aside>
        <div className="pm-sheet pm-stack" data-step={step + 1}>
          <h3 tabIndex={-1} ref={heading}>الخطوة {step + 1} من {steps.length} · {steps[step]}</h3>
          {step === 0 && <>
            <h4 className="pm-group-title">بيانات المنتج</h4>
            <div className="pm-pair">
              <label className="field">اسم المنتج بالعربي
                <input name="name" required maxLength={120} value={product.name} onChange={(e) => update({ name: e.target.value })} />
              </label>
              <label className="field">الاسم بالإنجليزية (اختياري)
                <input name="englishName" dir="ltr" lang="en" maxLength={120} value={product.englishName || ""} onChange={(e) => update({ englishName: e.target.value })} />
              </label>
            </div>
            <label className="field">التصنيف الرئيسي
              <select name="categoryId" value={product.categoryId} onChange={(e) => update({ categoryId: e.target.value })}>
                {config.categories.map((c) => <option key={c.id} value={c.id}>{c.name}{c.visible === false ? " (مخفي)" : ""}</option>)}
              </select>
            </label>
            <details>
              <summary>تصنيفات إضافية ({product.otherCategories.length})</summary>
              <Editor name="otherCategories" value={product.otherCategories} config={config}
                onChange={(value) => update({ otherCategories: value as string[] })} />
            </details>
            <label className="field">وصف مختصر (اختياري)
              <textarea name="shortDescription" rows={2} maxLength={250} value={product.shortDescription || ""}
                onChange={(e) => update({ shortDescription: e.target.value })} />
            </label>
            <label className="field">وصف المنتج
              <textarea name="description" rows={4} maxLength={1500} value={product.description} onChange={(e) => update({ description: e.target.value })} />
            </label>
            <ProductDetailsEditor product={product} update={update} />
            <details data-section="identifiers">
              <summary>رابط المنتج والكود الداخلي</summary>
              <div className="pm-pair">
                <label className="field">رابط المنتج
                  <input dir="ltr" name="slug" required maxLength={70} value={product.slug} onChange={(e) => update({ slug: e.target.value })} />
                </label>
                <label className="field">الكود الداخلي
                  <input dir="ltr" name="id" required={!original} readOnly={!!original} maxLength={70} value={product.id}
                    onChange={original ? undefined : (e) => update({ id: e.target.value })} />
                </label>
              </div>
              <small>{original ? "الكود ثابت بعد الحفظ. تغيير الرابط ممكن يعطّل الروابط القديمة." : "الرابط والكود بيتولّدوا تلقائيًا. لو هتعدّلهم استخدم حروف إنجليزية صغيرة وأرقام وشرطات."}</small>
            </details>
          <h4 className="pm-group-title">صور المنتج</h4>
            <p>أول صورة هي الغلاف. أضف لحد ٥ صور إضافية توضّح الورق والمقاس والتشطيب.</p>
            <MediaPicker scope="catalog" values={images}
              seoSlug={product.slug} seoName={product.name}
              onUpload={({ alt, index }) => { if (index === 0 && alt && !product.imageAlt) update({ imageAlt: alt }); }}
              onChange={([image = "", ...gallery]) => update({ image, gallery, imageAlt:image===product.image?product.imageAlt:'' })} />
            <label className="field">وصف صورة الغلاف للقارئ الصوتي
              <input name="imageAlt" value={product.imageAlt || ''} maxLength={170} onChange={e=>update({imageAlt:e.target.value})}/>
              <small>اوصف اللي ظاهر في الصورة، زي شكل الحواف وترتيب الوش والضهر.</small>
            </label>
            <ProductVideoField product={product} update={update} />
            <details>
              <summary>استخدام صورة من ملفات المتجر</summary>
              <form className="pm-stack" onSubmit={(event) => {
                event.preventDefault();
                const input = new FormData(event.currentTarget).get("photo");
                if (typeof input === "string" && canLeaveStep()) update({ image: input, imageAlt:input===product.image?product.imageAlt:'' });
              }}>
                <label className="field">اسم صورة المنتج
                  <input dir="ltr" name="photo" required maxLength={70} pattern="(?!media-)[a-z0-9\-]+"
                    defaultValue={product.image.startsWith("media-") ? "" : product.image} key={product.image} />
                </label>
                <small>اكتب اسم ملف موجود في <bdi dir="ltr">/shop/</bdi> من غير امتداد <bdi>.webp</bdi>. استبدال الغلاف بيحافظ على باقي الصور.</small>
                <button type="submit" className="button secondary">استخدام كغلاف</button>
              </form>
            </details>
            <div className="pm-pair">
              <Editor name="artwork" value={product.artwork} onChange={(value) => update({ artwork: value as Product["artwork"] })} />
              <label className="field">لون عرض المنتج
                <input type="color" name="color" value={product.color} onChange={(e) => update({ color: e.target.value })} />
              </label>
            </div>
            <small>لو مفيش غلاف، المتجر بيستخدم صورة بديلة حسب شكل العرض.</small>
          </>}
          {step === 1 && <ProductChoicesEditor config={config} product={product} update={update} section="choices" />}
          {step === 2 && <>
            <ProductChoicesEditor config={config} product={product} update={update} section="pricing" />
            {product.listed && <details><summary>باقات قديمة (سعر ثابت لكل باقة)</summary>
              <PricingFields product={product} update={update} switchMethod={() => {
                setAlternatePricing(product.pricing);
                update({ pricing: alternatePricing });
              }} />
            </details>}
            <fieldset className="pm-modes">
              <legend>إزاي يظهر المنتج في المتجر؟</legend>
              {Object.entries(modes).map(([key, { label, hint }]) => (
                <label key={key}>
                  <input type="radio" name="mode" value={key} checked={mode(product) === key}
                    onChange={() => update({
                      active: key === "instant",
                      inquiries: key !== "draft",
                    })} />
                  <span><strong>{label}</strong><small>{hint}</small></span>
                </label>
              ))}
            </fieldset>
            {product.active && !config.settings.pricesVerified && <p className="notice">أسعار المتجر لسه مش معتمدة. الشراء خارج بيئة التجربة محتاج اعتماد الأسعار من الإعدادات.</p>}
            <p>{chosen && "المنتج مختار للرئيسية. "}اختيار المنتجات المميزة بيتم بشكل مستقل من محرر واجهة المتجر.</p>
            <label className="field">وقت التنفيذ (اختياري)
              <input name="turnaroundText" maxLength={120} placeholder="فاضي = وقت مبدئي حسب التصنيف يُأكد على واتساب" value={product.turnaroundText || ""} onChange={(e) => update({ turnaroundText: e.target.value })} />
              <small>اكتبه بصياغتك زي «2–3 أيام عمل». طول ما هو فاضي العميل هيشوف الوقت المبدئي للتصنيف موسوم إنه يُأكد على واتساب.</small>
            </label>
            <details>
              <summary>محركات البحث (اختياري — سيبها فاضية وهنستخدم اسم المنتج)</summary>
              <div className="pm-stack">
                <label className="field">عنوان محركات البحث
                  <input name="seoTitle" maxLength={120} value={product.seoTitle || ""} onChange={(e) => update({ seoTitle: e.target.value })} />
                </label>
                <label className="field">وصف محركات البحث
                  <textarea name="seoDescription" rows={3} maxLength={300} value={product.seoDescription || ""} onChange={(e) => update({ seoDescription: e.target.value })} />
                </label>
              </div>
            </details>
            <details><summary>المشاركة والنسخة الإنجليزية</summary>
              <p>صفحة المنتج الإنجليزية بتظهر لما تضيف الاسم بالإنجليزية في الخطوة الأولى والوصف هنا. اختيار المواصفات والطلب بالعربي.</p>
              {([['socialTitle','عنوان المشاركة',120],['socialDescription','وصف المشاركة',300],['englishDescription','وصف المنتج بالإنجليزية',800],['seoTitleEn','عنوان البحث بالإنجليزية',120],['seoDescriptionEn','وصف البحث بالإنجليزية',300]] as const).map(([key,label,max])=><label className="field" key={key}>{label}
                <textarea name={key} maxLength={max} rows={max>120?3:1} dir={key.startsWith('social')?'auto':'ltr'} value={product[key]||''} onChange={e=>update({[key]:e.target.value})}/>
              </label>)}
            </details>
            <ul className="muted">
              {!product.seoTitle?.trim() && <li>هنستخدم اسم المنتج في نتائج البحث.</li>}
              {!product.description.trim() && <li>ضيف وصف يوضّح الاستخدام قبل النشر.</li>}
              {product.image && !product.imageAlt?.trim() && <li>صورة الغلاف محتاجة وصف في خطوة المنتج والصور.</li>}
              {(!product.englishName?.trim() || !product.englishDescription?.trim()) && <li>الترجمة غير مكتملة. الصفحة العربية بس هي اللي هتظهر.</li>}
              {config.products.some(p=>p.id!==product.id && (p.seoTitle||p.name)===(product.seoTitle||product.name)) && <li>عنوان البحث مستخدم لمنتج تاني. وضّح الفرق بينهم.</li>}
            </ul>
          </>}
          {reviewing && <>
            {errors.size > 0 && <div className="error" role="alert">
              <strong>قبل الحفظ، راجع الخطوات دي</strong>
              {Array.from(errors, ([index, message]) => (
                <button key={index} type="button" className="text-link" onClick={() => changeStep(index)}>{steps[index]} · {message}</button>
              ))}
            </div>}
            <ProductReview product={product} config={config} />
          </>}
          <div className="pm-row pm-between pm-footer">
            <span className="pm-row">
              {step > 0 && <button type="button" className="button secondary" onClick={() => changeStep(step - 1)}><ArrowRight size={17} aria-hidden />السابق</button>}
              <button type="button" className="button secondary" onClick={leave}>إلغاء من غير حفظ</button>
            </span>
            {reviewing ? <button key="save" type="button" className="button" data-action="save" onClick={submit} disabled={!!errors.size || stale || busy}>
              <Check size={18} aria-hidden />{busy ? "جاري الحفظ…" : archiving ? "تأكيد الأرشفة" : mode(product) === "draft" ? "حفظ كمسودة" : "حفظ ونشر المنتج"}
            </button> : <button key="next" className="button" type="button" data-action="next" onClick={() => changeStep(step + 1)}>
              التالي · {steps[step + 1]}<ArrowLeft size={18} aria-hidden />
            </button>}
          </div>
        </div>
      </div>
      </div>
    </EditPage>
  );
}
