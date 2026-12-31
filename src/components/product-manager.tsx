import Image from "next/image";
import { isShown } from "@/lib/product-visibility";
import { type Ref, type RefObject, useCallback, useDeferredValue, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import {
  ArrowRight, Calculator, Check, FilePenLine, MessageSquare, Plus, Star, X,
} from "lucide-react";
import { api, egp, productsCount, UnconfirmedResponse } from "@/lib/client";
import { plainNumber } from "@/lib/number-input";
import { OFFERS_CATEGORY, sortedCategories } from "@/lib/categories";
import { keepLaunchOnly, LAUNCH_PRODUCT_IDS, outsideLaunch } from "@/lib/launch-products";
import { anchorApproved, priceApprovalSummary, shownPriceApproved, shownStart, speakingPacks } from "@/lib/price-approval";
import { defaultAutoPricing, productSchema, type ShopConfig } from "@/lib/schema";
import type { EditorGuard } from "./admin";
import { ask } from "./confirm-dialog";
import { Editor } from "./admin-editor";
import { CopyFixes } from "./copy-fixes";
import { PaperFixes } from "./paper-fixes";
import { ChoiceSetup } from "./choice-setup";
import { choiceSetupRows } from "@/lib/choice-setup";
import { SizeList } from "./size-list";
import { picksSize } from "@/lib/product-size";
import { EditPage, RowMenu } from "./row-menu";
import { MediaPicker } from "./media-picker";
import { CoverFocus } from "./cover-focus";
import { imagePath, isBundledImage, ownPictures, productImage } from "@/lib/product-image";
import { PricingModeEditor } from "./customer-choices-editor";
import { ProductChoices, ProductPrices } from "./product-choice-tables";
import { SearchAdd } from "./search-add";
import { RecordMissing } from "./record-missing";
import { autoCombinationPrices, pricedSize } from "@/lib/auto-pricing";
import { resolveCustomerChoices } from "@/lib/customer-choices";
import { startingPriceInfo } from "@/lib/discovery";
import { MAX_VIDEO_BYTES, resolveProductVideo } from "@/lib/product-video";

type Product = ShopConfig["products"][number];
type ManagerProps = {
  config: ShopConfig;
  version: string;
  editorGuard: Ref<EditorGuard>;
  refresh: () => Promise<void>;
  featured: string[];
};
/** One product, or (for an Excel import) the full list. */
type Save = (change: Product | Product[], message: string, undo?: Undo) => Promise<void>;
type Session = { initial: Product; original?: Product; version: string };
type Feedback = { text: string; error?: boolean; retry?: "saved" | "unknown"; approved?: string; undo?: Undo };
/** How each product was shown before it was hidden, so one press puts it back. */
type Shown = Pick<Product, "active" | "inquiries" | "hidden">;
type Undo = { shown: Record<string, Shown>; message: string };

/** Everything that sets a product's price, to tell a price edit from others. */
const priceWords = (product: Product) => JSON.stringify([
  product.combinationPrices.map((entry) => [entry.selections, entry.price]), product.startingPrice, product.pricingMode,
  product.pricingMode === "auto" ? product.autoPricing : null,
]);

const modes = {
  draft: { label: "مسودة", hint: "مخفي من المتجر. تقدر تعدّله وتنشره بعدين.", icon: FilePenLine },
  inquiry: { label: "طلب عرض سعر", hint: "شغل خاص: العميل يبعت المواصفات والسعر يتأكد معاه على واتساب.", icon: MessageSquare },
  detailed: { label: "سعر مفصل", hint: "منتج قياسي ظاهر باختياراته وأسعاره، والتأكيد على واتساب.", icon: Calculator },
  instant: { label: "بيع فوري", hint: "العميل يختار التركيبة ويشوف سعرها ويأكد على واتساب.", icon: Calculator },
};
/** The parts of the product page, in the order the work happens. */
const parts = { basics: "الاسم والوصف", photos: "الصور", choices: "اللي العميل بيختاره", prices: "الأسعار", more: "تفاصيل زيادة" };
type Part = keyof typeof parts;

const hiding = (products: Product[], message: string): Undo => ({
  message,
  shown: Object.fromEntries(products.map(({ id, active, inquiries, hidden }) => [id, { active, inquiries, hidden }])),
});

function mode(product: Product) {
  // A quote-mode product is browsable as a quote request even if the legacy
  // inquiries flag was never set, so it never reads as a hidden draft.
  if (product.active) return "instant";
  if (!isShown(product)) return "draft";
  return product.saleMode === "quote" ? "inquiry" : "detailed";
}

function newProduct(config: ShopConfig): Product {
  const id = `product-${crypto.randomUUID().slice(0, 8)}`;
  return {
    id, slug: id, name: "", description: "", image: "", gallery: [],
    categoryId: (config.categories.find((item) => item.id !== OFFERS_CATEGORY) ?? config.categories[0]).id, otherCategories: [],
    color: "#fafbfe", artwork: "cards", active: false, inquiries: false, hidden: true,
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
  const bundled = resolveProductVideo({ id: product.id, slug: product.slug, name: product.name });
  const set = (patch: Partial<typeof video>) => update({ video: { ...video, ...patch } });
  async function upload(file: File) {
    setError("");
    if (!["video/mp4", "video/webm"].includes(file.type))
      return setError("اختار فيديو MP4 أو WebM.");
    if (file.size > MAX_VIDEO_BYTES)
      return setError("الفيديو أكبر من 1 ميجابايت. اختار Loop قصير مضغوط.");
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
      <legend className="sr-only">فيديو المنتج</legend>
      <p>
        {video.src
          ? "في فيديو مرفوع منك هيظهر في صفحة المنتج."
          : bundled
            ? "في فيديو توضيحي جاهز للمنتج ده هيظهر في صفحته. ارفع فيديو من عندك لو عايز تبدّله."
            : "مفيش فيديو للمنتج ده. ارفع Loop قصير لو عايز يظهر في صفحته."}
      </p>
      <label className="cc-check">
        <input type="checkbox" role="switch" checked={video.enabled !== false}
          onChange={(e) => set({ enabled: e.target.checked })} />
        إظهار فيديو المنتج في صفحته
      </label>
      <label className="field">رفع أو استبدال الفيديو (MP4 أو WebM، لحد 1 ميجابايت)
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
  const uploaded = !isBundledImage(image), { imageFocus } = product;
  return (
    <span className={large ? "pm-photo pm-large" : "pm-photo"} style={{ backgroundColor: product.color }}>
      {image ? <Image
        fill alt="" unoptimized={uploaded} sizes={large ? "(max-width: 700px) 90vw, 320px" : "64px"}
        src={imagePath(image)} style={imageFocus && { objectPosition: `${imageFocus.x}% ${imageFocus.y}%` }}
      /> : <small className="missing-photo">بدون صورة</small>}
    </span>
  );
}

function Status({ product }: { product: Product }) {
  const { label, icon: Icon } = modes[mode(product)];
  return <span className="pm-status" data-mode={mode(product)}><Icon aria-hidden size={17} />{label}</span>;
}

export function ProductManager({ config, version, editorGuard, refresh, featured, asked, record, showRecord }: ManagerProps & {
  /** Orders and messages per product, for lists that start with the best sellers. */
  asked?: Record<string, number>;
  /** The product the address names. */
  record?: string; showRecord: (id?: string) => void;
}) {
  const sessionFor = (id?: string): Session | undefined => {
    const original = id ? config.products.find((item) => item.id === id) : undefined;
    return original && { version, original, initial: original };
  };
  const [session, setSession] = useState<Session | undefined>(() => sessionFor(record));
  // Back and Forward change the address; the open product follows it.
  const [seen, setSeen] = useState(record);
  if (seen !== record) {
    setSeen(record);
    if (record !== session?.original?.id) setSession(sessionFor(record));
  }
  // A saved product stays open, over the copy the server just sent back.
  const [reopen, setReopen] = useState<string>();
  if (reopen) {
    setReopen(undefined);
    const next = sessionFor(reopen);
    if (next) setSession(next);
  }
  const openAfter = useRef<string>(undefined);
  const [filters, setFiltersState] = useState({ query: "", status: "", sort: "catalog", quick: "", category: "" });
  // Render 24 at a time: 147 full rows made the list heavy to open/scroll.
  const [visibleCount, setVisibleCount] = useState(24);
  const setFilters = (next: typeof filters) => {
    setFiltersState(next);
    setVisibleCount(24);
  };
  const [feedback, report] = useState<Feedback>();
  const [listing, setListing] = useState(false);
  const [settingUp, setSettingUp] = useState(false);
  const [busy, setBusy] = useState(false);
  const confirmed = useRef(false);
  const lock = useRef(false);
  const notice = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (feedback) notice.current?.focus();
  }, [feedback]);

  async function reload(outcome: "saved" | "unknown", message: string, approved?: string, undo?: Undo) {
    confirmed.current = outcome === "saved";
    try {
      await refresh();
      if (outcome === "unknown" && session) {
        report({ text: "اتحدّثت البيانات. تعديلاتك لسه هنا. راجع نسخة المتجر قبل الحفظ مرة تانية." });
      } else if (session && openAfter.current) {
        confirmed.current = false;
        setReopen(openAfter.current);
        showRecord(openAfter.current);
        report({ text: message, approved, undo });
      } else {
        close();
        setSettingUp(false);
        report({ text: message, approved, undo });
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

  const save: Save = (change, message, undo) => {
    // Editing a price approves it. That is said where it can be undone.
    const before = Array.isArray(change) ? undefined : config.products.find((item) => item.id === change.id);
    const approves = !Array.isArray(change) && !config.settings.pricesVerified && !anchorApproved(config, change) && (change.saleMode !== "quote" || Number(change.startingPrice) > 0) && isShown(change) &&
      before && priceWords(before) !== priceWords(change);
    // A file can change many prices at once, and each of them is approved too.
    const moved = Array.isArray(change) && !config.settings.pricesVerified ? change.filter((item) => {
      const old = config.products.find((entry) => entry.id === item.id);
      return isShown(item) && (item.saleMode !== "quote" || Number(item.startingPrice) > 0) && !anchorApproved(config, item) && (old ? priceWords(old) !== priceWords(item) : !item.seededPrice);
    }).length : 0;
    openAfter.current = session && (Array.isArray(change) ? session.original?.id : change.id);
    return send(() =>
      api("admin", { section: "products", version, ...(Array.isArray(change) ? { value: change } : { item: change }) }, "PATCH"),
      approves ? `${message} السعر ده بقى معتمد.`
        : moved ? `${message} أسعار ${productsCount(moved)} اتغيّرت وبقت معتمدة. تقدر تتراجع من «مراجعة الأسعار».` : message, approves ? change.id : undefined, undo);
  };
  const setApproval = (product: Product, approved: boolean) => {
    openAfter.current = session?.original?.id;
    void send(() => api("admin/price-approval", { ids: [product.id], approved, version }),
    approved ? `سعر «${product.name}» بقى معتمد.` : `رجع سعر «${product.name}» مبدئي لحد ما تعتمده. الرقم نفسه ما اتغيّرش.`, approved ? product.id : undefined);
  };

  async function send(request: () => Promise<unknown>, message: string, approved?: string, undo?: Undo) {
    if (lock.current || feedback?.retry || (session && session.version !== version)) return;
    lock.current = true;
    setBusy(true);
    report(undefined);
    try {
      await request();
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
    await reload("saved", message, approved, undo);
  }

  function open(original?: Product) {
    confirmed.current = false;
    report(undefined);
    setSession({ version, original, initial: original || newProduct(config) });
    showRecord(original?.id);
  }
  function close() {
    setSession(undefined);
    showRecord();
  }

  function cancel() {
    report(undefined);
    close();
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
      ...product, active: false, inquiries: false, hidden: true,
      customerChoices: structuredClone(product.customerChoices),
      customerChoicesInitialized: true, id: `product-${suffix}`,
      image: productImage(product.id, product.image),
      slug: `${product.slug.slice(0, 56)}-copy-${suffix}`,
      name: `نسخة من ${product.name}`.slice(0, 120),
    };
    void save(copy, `اتحفظت «${copy.name}» كمسودة بكود ورابط جديدين، وبنفس اختيارات العميل.`);
  }

  // Nothing is lost: the notice that says it is hidden also brings it back.
  function archive(product: Product) {
    void save({ ...product, active: false, inquiries: false, hidden: true },
      `تمت أرشفة «${product.name}». تقدر تلاقيه في المسودات.`, hiding([product], `«${product.name}» رجع ظاهر في المتجر.`));
  }

  // Season offers: in or out from the row itself, and its own category stays.
  const offers = config.categories.find((item) => item.id === OFFERS_CATEGORY);
  const inOffers = (product: Product) => product.otherCategories.includes(OFFERS_CATEGORY);
  function setOffer(product: Product, on: boolean) {
    void save({ ...product, otherCategories: on ? [...product.otherCategories, OFFERS_CATEGORY] : product.otherCategories.filter((id) => id !== OFFERS_CATEGORY) },
      on ? `«${product.name}» دخل قسم «${offers!.name}».` : `«${product.name}» خرج من قسم «${offers!.name}».`);
  }

  function publish(product: Product) {
    void save({ ...product, inquiries: true, hidden: false }, `«${product.name}» ظاهر في المتجر دلوقتي.`);
  }

  /** Puts back only what hiding changed, over the products as they are now. */
  function takeBack({ shown, message }: Undo) {
    void save(config.products.map((item) => (shown[item.id] ? { ...item, ...shown[item.id] } : item)), message);
  }

  const outside = outsideLaunch(config.products);
  const waiting = useMemo(() => choiceSetupRows(config).length, [config]);
  function launchOnly() {
    setListing(false);
    void save(keepLaunchOnly(config.products), `المتجر بيعرض المنتجات اللي اخترتها بس. ${productsCount(outside.length)} بقوا مسودة.`,
      hiding(outside, `رجع ${productsCount(outside.length)} للمتجر زي ما كانوا.`));
  }

  const categories = new Map(config.categories.map((item) => [item.id, item.name]));
  // One price-state name per product, from the same summary the home
  // action card and price centre use.
  const priceSummary = priceApprovalSummary(config);
  const priceById = new Map(priceSummary.priced.map((item) => [item.product.id, item]));
  const missingIds = new Set(priceSummary.missing.map(({ product }) => product.id));
  const priceState = (p: Product): { label: string; price?: number } => {
    if (!isShown(p)) return { label: "مخفي من المتجر" };
    if (p.saleMode === "quote") return { label: "عرض سعر على واتساب" };
    if (missingIds.has(p.id) || !priceById.has(p.id)) return { label: "من غير سعر" };
    const { price, approved } = priceById.get(p.id)!;
    return {
      price,
      label: approved ? "سعر أساسي معتمد" : "سعر أساسي مبدئي",
    };
  };
  const hasVideo = (p: Product) =>
    Boolean(resolveProductVideo(p));
  const query = filters.query.trim().toLowerCase();
  const results = session ? [] : config.products.filter((p) =>
    (!filters.status || filters.status === mode(p)) &&
    (!filters.category || p.categoryId === filters.category || p.otherCategories.includes(filters.category)) &&
    (!filters.quick ||
      (filters.quick === "no-price" && priceState(p).label === "من غير سعر") ||
      (filters.quick === "no-video" && !hasVideo(p)) ||
      (filters.quick === "launch" && LAUNCH_PRODUCT_IDS.has(p.id)) ||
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
          {feedback.approved && <button type="button" className="text-link" disabled={busy} onClick={() => {
            const product = config.products.find((item) => item.id === feedback.approved);
            if (product) setApproval(product, false);
          }}>تراجع</button>}
          {feedback.undo && <button type="button" className="text-link" disabled={busy} onClick={() => takeBack(feedback.undo!)}>تراجع</button>}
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
          <ProductEditor key={session.original?.id ?? "new"} session={session} config={config} featured={featured} stale={session.version !== version}
            editorGuard={editorGuard} confirmed={confirmed}
            save={save} approve={(product) => setApproval(product, true)} cancel={cancel} busy={busy} />
        ) : record && !busy && !config.products.some((item) => item.id === record) ? (
          <RecordMissing what={`المنتج ${record}`} back={() => showRecord()} />
        ) : listing ? (
          <EditPage title={`${productsCount(outside.length)} هيختفوا من المتجر`} backLabel="رجوع للمنتجات" onBack={() => setListing(false)}>
            <p>المنتجات دي ظاهرة للعميل ومش في القايمة اللي اخترتها. لو حوّلتها لمسودة هتختفي من المتجر، وصورها وأسعارها هتفضل محفوظة. تقدر تتراجع على طول، أو تنشر أي منتج منها بعدين.</p>
            <ul className="pm-affected">{outside.map((product) => <li key={product.id}><bdi>{product.name}</bdi> <small>{categories.get(product.categoryId)}</small></li>)}</ul>
            <div className="pm-row">
              <button type="button" className="button" disabled={!outside.length} onClick={launchOnly}>حوّل {productsCount(outside.length)} لمسودة</button>
            </div>
          </EditPage>
        ) : settingUp ? (
          <EditPage title="الاختيارات والأسعار من ورقي" backLabel="رجوع للمنتجات" onBack={() => setSettingUp(false)}>
            <ChoiceSetup config={config} apply={(picks, file) => {
              const form = new FormData();
              if (file) form.set("file", file);
              form.set("picks", JSON.stringify(picks));
              form.set("version", version);
              void send(() => api("admin/choice-setup", form), `اتحفظت اختيارات ${productsCount(picks.length)}.`);
            }} />
          </EditPage>
        ) : (
          <div ref={list} className="pm-stack">
            <div className="pm-row pm-between">
              <h2>كل المنتجات <bdi>({config.products.length})</bdi></h2>
              <div className="pm-row">
                <button className="button" type="button" data-action="create" onClick={() => open()}>
                  <Plus size={18} aria-hidden />إضافة منتج
                </button>
                <RowMenu label="خيارات كل المنتجات" items={[
                  { label: "ارفع ملف التسعير…", onSelect: () => setSettingUp(true) },
                  ...(outside.length > 0 ? [{ label: "سيب المنتجات اللي اخترتها بس…", onSelect: () => setListing(true) }] : []),
                ]} />
              </div>
            </div>
            {waiting > 0 && (
              <div className="pm-launch">
                <p>اختيارات جديدة من ورقك مستنية موافقتك: <bdi>{productsCount(waiting)}</bdi></p>
                <button type="button" className="button secondary" onClick={() => setSettingUp(true)}>راجعها</button>
              </div>
            )}
            <SizeList config={config} version={version} editorGuard={editorGuard} asked={asked} apply={(answers) =>
              send(() => api("admin/product-sizes", { answers, version }), "اتحفظت المقاسات، وهتبان للعميل جنب السعر وفي رسالة الواتساب.")} />
            <PaperFixes config={config} apply={(picks) =>
              send(() => api("admin/paper-fixes", { picks, version }), "اتحفظ الورق. الأسعار زي ما هي.")} />
            <CopyFixes config={config} apply={(keys) =>
              void send(() => api("admin/copy-fixes", { keys, version }), "اتحفظت التصحيحات. الأسماء والنصوص بقت واحدة في اللوحة والمتجر.")} />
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
                  {sortedCategories(config.categories).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
              <details className="pm-more-filters">
                <summary>فلاتر تانية{filters.quick || filters.sort !== "catalog" ? " •" : ""}</summary>
                <div>
                  <label className="field">فلتر سريع
                    <select value={filters.quick} onChange={(e) => setFilters({ ...filters, quick: e.target.value })}>
                      <option value="">الكل</option>
                      <option value="launch">المنتجات اللي اخترتها</option>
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
              </details>
            </div>
            {(query || filters.status || filters.quick || filters.category) && <div className="pm-row pm-between">
              <span role="status">{results.length ? `نتائج البحث (${results.length})` : "مفيش منتجات مطابقة."}</span>
              <button className="text-link" type="button" onClick={() => setFilters({ ...filters, query: "", status: "", quick: "", category: "" })}>عرض الكل</button>
            </div>}
            <div className="admin-table-wrap">
              <table className="admin-table product-table">
                <thead><tr><th>الصورة</th><th>المنتج</th><th>التصنيف</th><th>السعر الأساسي</th><th>حالة النشر</th><th>إجراءات</th></tr></thead>
                <tbody>
                  {results.slice(0, visibleCount).map((p) => (
                    <tr key={p.id} data-product-id={p.id}>
                      <td data-label="الصورة"><Photo product={p} /></td>
                      <td data-label="المنتج">
                        <strong><bdi>{p.name}</bdi></strong>
                        {featured.includes(p.id) && <> <Star size={14} role="img" aria-label="مختار للرئيسية" className="pm-star" /></>}
                        <br /><small>{p.customerChoices.length ? `${p.customerChoices.length} مجموعات اختيار` : "من غير اختيارات"}</small>
                      </td>
                      <td data-label="التصنيف">{categories.get(p.categoryId)}{offers && inOffers(p) && <><br /><small>+ {offers.name}</small></>}</td>
                      <td data-label="السعر الأساسي">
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
                              const value = plainNumber(event.target.value);
                              event.target.value = value;
                              if (value !== p.startingPrice)
                                void save({ ...p, startingPrice: value },
                                  `اتعدّل سعر «يبدأ من» ل${p.name}.`);
                            }} /></>
                        )}
                      </td>
                      <td data-label="حالة النشر"><Status product={p} /></td>
                      <td data-label="إجراءات">
                        <RowMenu label={`إجراءات ${p.name}`} items={[
                          { label: "تعديل كامل", onSelect: () => open(p) },
                          { label: "معاينة في المتجر", href: `/products/${p.slug}` },
                          ...(offers && p.categoryId !== OFFERS_CATEGORY ? [{ label: inOffers(p) ? `شيله من «${offers.name}»` : `ضيفه لـ«${offers.name}»`, onSelect: () => setOffer(p, !inOffers(p)) }] : []),
                          { label: "نسخ كمسودة", onSelect: () => duplicate(p) },
                          ...(mode(p) !== "draft"
                            ? [{ label: "إيقاف (أرشفة)", danger: true, onSelect: () => archive(p) }]
                            : [{ label: "نشر في المتجر", onSelect: () => publish(p) }]),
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
          <button type="button" className="button" onClick={async () => {
            if (await ask({ title: "تستبدل كل المنتجات ببيانات الملف؟", effect: "أي منتج مش موجود في الملف هيتشال من القائمة.", yes: "استبدل المنتجات", danger: true }))
              void save(preview.value, "اتحفظت بيانات الاستيراد.");
          }}>اعتماد بيانات الاستيراد</button>
        </>}
      </div>
    </details>
  );
}

function reviewProduct(p: Product, config: ShopConfig, original?: Product) {
  const errors = new Map<Part, string>();
  const parsed = productSchema.safeParse(p);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const field = String(issue.path[0]);
      if (["gallery", "image", "artwork", "color"].includes(field))
        errors.set("photos", "راجع صورة الغلاف ولون العرض. أضف لحد 5 صور إضافية.");
      else if (["quantities", "sides", "colors", "turnaround"].includes(field))
        errors.set("choices", "حدّد الأوجه وكميات صحيحة من 1 إلى 100000، وكل اختيار في حدود 120 حرف.");
      else if (field === "packs")
        errors.set("prices", `راجع كود واسم وسعر وتكلفة الباقة رقم ${Number(issue.path[1]) + 1}.`);
      else if (["pricing", "priceBreaks", "overheadPct"].includes(field))
        errors.set("prices", "راجع نسب الربح والتشغيل. بداية كل شريحة لازم تكون عدد صحيح موجب.");
      else if (field === "customerChoices" || field === "saleMode")
        errors.set("choices", "راجع اختيارات العميل: كل إضافة سعر خاصة لازم تكون فاضية (يُأكد على واتساب) أو رقم بالجنيه.");
      else if (field === "seoTitle" || field === "seoDescription")
        errors.set("more", "راجع طول عنوان ووصف محركات البحث.");
      else if (field === "details") errors.set("more", "راجع تفاصيل صفحة المنتج: كل سؤال شائع محتاج سؤال وإجابة، أو احذفه.");
      else if (field === "name") errors.set("basics", "اكتب اسم المنتج بالعربي.");
      else if (["autoPricing", "combinationPrices", "startingPrice", "startingPriceUnit", "pricingMode", "turnaroundText"].includes(field))
        errors.set("prices", "راجع أرقام التسعير: كل خانة سعر تقبل رقم بس، زي 12.5، والنسب من 0 إلى 100.");
      else if (["shortDescription", "description", "video", "imageAlt"].includes(field))
        errors.set("basics", "راجع طول الوصف ووصف الصورة أو الفيديو.");
      else errors.set("more", "راجع بيانات المنتج. الكود والرابط يقبلوا حروف إنجليزية صغيرة وأرقام وشرطات فقط.");
    }
  }
  if (config.products.some((item) => item.id !== original?.id && (p.id === item.id || p.slug === item.slug)))
    errors.set("more", "الكود أو الرابط مستخدم لمنتج تاني. اختار قيمة مختلفة.");
  const matrixPriced = p.combinationPrices.length > 0 && p.combinationPrices.every((entry) => Number(entry.price) > 0);
  if (p.listed && !matrixPriced) {
    if ((p.active && !p.packs.length) || p.packs.some((pack) => !pack.name.trim() || Number(pack.price) <= 0))
      errors.set("prices", "أضف باقة واحدة على الأقل. اكتب اسم كل باقة وسعر أكبر من صفر.");
    else if (new Set(p.packs.map((pack) => pack.id)).size !== p.packs.length)
      errors.set("prices", "استخدم كود مختلف لكل باقة.");
    else if (p.active && p.packs.some((pack) => !pack.cost))
      errors.set("prices", "اكتب تكلفة كل باقة قبل البيع الفوري أو خلي حالة المنتج «طلب عرض سعر».");
  }
  for (const assignment of p.customerChoices) {
    const group = config.choiceGroups.find((item) => item.id === assignment.groupId);
    if (!group) {
      errors.set("choices", "فيه مجموعة اختيارات مربوطة بالمنتج مش موجودة في المكتبة. شيلها من «اللي العميل بيختاره».");
      break;
    }
    const disabled = new Set(
      assignment.valueOverrides.filter((o) => o.enabled === false).map((o) => o.valueId),
    );
    if (group.values.every((value) => disabled.has(value.id))) {
      errors.set("choices", `لسه ما اخترتش حاجة من «${group.name}». ضيف واحد على الأقل، أو شيل «${group.name}» من المنتج.`);
      break;
    }
  }
  return errors;
}

type ProductFields = { product: Product; update: (values: Partial<Product>) => void };
/** Rich per-product detail sections shown below the order area. Every
 * field is optional: clearing a field (or deleting every FAQ) hides that
 * section on the storefront. Specs rows themselves come from the customer
 * choices, so they never drift from the real options; the specs note here
 * is only extra owner text under them. */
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
      <summary>كلام صفحة المنتج والأسئلة الشائعة</summary>
      <div className="pm-stack">
        <small>بيظهر تحت منطقة الطلب. أي خانة فاضية قسمها بيختفي.</small>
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


function PackFields({ product, update }: ProductFields) {
  const { packs } = product;
  function setPack(index: number, values: Partial<Product["packs"][number]>) {
    update({ packs: packs.map((item, i) => i === index ? { ...item, ...values } : item) });
  }

  return (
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
              <input name="price" dir="ltr" inputMode="decimal" value={pack.price} onChange={(e) => setPack(index, { price: plainNumber(e.target.value) })} />
            </label>
            <label className="field">تكلفة الباقة بالجنيه
              <input name="cost" dir="ltr" inputMode="decimal" value={pack.cost} onChange={(e) => setPack(index, { cost: plainNumber(e.target.value) })} />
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
}

/** Which finished size the prices above are for. */
function SizeField({ product, config, update }: { product: Product; config: ShopConfig; update: (values: Partial<Product>) => void }) {
  if (picksSize(config, product)) return null;
  const worked = product.pricingMode === "auto" && !product.sizeless ? pricedSize(config, product) : "";
  return (
    <div className="pm-pair size-field">
      <label className="field">المقاس اللي السعر ده عليه
        <input name="statedSize" maxLength={80} placeholder="مثلًا: 9 × 5 سم" disabled={!!product.sizeless || !!worked}
          value={worked || (product.sizeless ? "" : product.statedSize ?? "")} onChange={(e) => update({ statedSize: e.target.value })} />
        <small>{worked ? "جاي من حساب السعر الأوتوماتيك." : product.sizeless ? "العميل مش هيشوف كلام عن المقاس."
          : "لو فاضي، العميل يشوف «المقاس بنأكده معاك قبل الطباعة»."}</small>
      </label>
      <label className="size-none"><input type="checkbox" checked={!!product.sizeless} onChange={(e) => update({ sizeless: e.target.checked || undefined })} />مالوش مقاس (زي المج والقلم)</label>
    </div>
  );
}

function ProductPreview({ product, config }: { product: Product; config: ShopConfig }) {
  // Typing must stay light, so the example price follows a beat later.
  const settled = useDeferredValue(product);
  const from = useMemo(() => startingPriceInfo({
    ...settled,
    packs: speakingPacks(settled),
    customerChoices: resolveCustomerChoices(config, settled),
    combinationPrices: settled.saleMode !== "detailed" ? []
      : settled.pricingMode === "auto" ? autoCombinationPrices(config, settled).entries : settled.combinationPrices,
  }), [settled, config]);
  return (
    <div className="pe-preview" data-testid="product-preview">
      {product.image || !product.id.startsWith("product-") ? <Photo product={product} large /> : <div className="pm-empty-photo">لسه مفيش صورة</div>}
      <strong><bdi>{product.name.trim() || "منتج من غير اسم"}</bdi></strong>
      {from ? <span>ابتداءً من <b>{egp(from.price)}</b>{from.basis && <small>{from.basis}</small>}</span>
        : <span>السعر يُأكد على واتساب</span>}
    </div>
  );
}

/** One page for one product: the everyday parts open, the rare ones folded,
 * and the save button in sight the whole time. */
function ProductEditor({ session, config, stale, featured, editorGuard, confirmed, cancel, save, approve, busy }: {
  session: Session; config: ShopConfig; stale: boolean; featured: string[];
  editorGuard: Ref<EditorGuard>; confirmed: RefObject<boolean>;
  cancel: () => void; save: Save; approve: (product: Product) => void; busy: boolean;
}) {
  const { original, initial } = session;
  // The saved price a customer sees now, not the one being typed.
  const waits = useMemo(() => !!original && !!shownStart(config, original) && !shownPriceApproved(config, original), [config, original]);
  const [product, setProduct] = useState(initial);
  // Problems show after the first try to save, then follow the edits.
  const [tried, setTried] = useState(false);
  const [base, setBase] = useState(initial);
  if (base !== initial) {
    setBase(initial);
    setProduct(initial);
    setTried(false);
  }
  const page = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); page.current?.scrollIntoView({ block: "start" }); }, []);
  const changed = useCallback(() => initial !== product && JSON.stringify(initial) !== JSON.stringify(product), [initial, product]);
  const uploading = useCallback(() => !!page.current?.querySelector("progress"), []);
  useImperativeHandle(editorGuard, (): EditorGuard => ({
    section: "products", version: session.version, changed: () => !confirmed.current && (changed() || uploading()),
  }), [session.version, confirmed, changed, uploading]);
  const errors = tried ? reviewProduct(product, config, original) : new Map<Part, string>();
  const images = ownPictures(product);
  const current = mode(product);
  const dirty = changed();

  function update(values: Partial<Product>) {
    setProduct((now) => ({ ...now, ...values }));
  }
  const goTo = (part: Part) => {
    const target = page.current?.querySelector<HTMLElement>(`#pe-${part}`);
    if (target instanceof HTMLDetailsElement) target.open = true;
    target?.scrollIntoView({ block: "start", behavior: "smooth" });
  };

  function submit() {
    if (stale || busy) return;
    if (uploading()) return window.alert("استنى الصورة لما تخلّص رفع، وبعدها احفظ.");
    const problems = reviewProduct(product, config, original);
    if (problems.size) {
      setTried(true);
      return goTo([...problems.keys()][0]);
    }
    // Technical mapping is derived internally from the customer choices —
    // the owner never picks paper/machine codes in the editor.
    const assignedGroups = product.customerChoices.flatMap((item) => {
      const group = config.choiceGroups.find((entry) => entry.id === item.groupId);
      const off = new Set(item.valueOverrides.filter((entry) => entry.enabled === false).map((entry) => entry.valueId));
      return group ? [{ values: group.values.filter((value) => !off.has(value.id)) }] : [];
    });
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
    void save(original ? { ...saved, id: original.id } : saved, `اتحفظ «${product.name}» بحالة «${modes[current].label}».`,
      original && isShown(original) && current === "draft" ? hiding([original], `«${original.name}» رجع ظاهر في المتجر.`) : undefined);
  }

  async function leave() {
    if (uploading() && !(await ask({ title: "الصورة لسه بتترفع. ترجع؟", effect: "الرفع هيتلغي.", yes: "الغي الرفع وارجع", no: "استنى الرفع" }))) return;
    if (!changed() || await ask({ title: "ترجع من غير ما تحفظ؟", effect: "التعديلات على المنتج ده مش هتتحفظ.", yes: "ارجع من غير حفظ", no: "كمّل تعديل" })) cancel();
  }

  const title = original ? product.name.trim() || original.name : product.name.trim() || "منتج جديد";
  const problem = (part: Part) => errors.has(part) && <p role="alert" className="error">{errors.get(part)}</p>;
  return (
    <section className="pe" ref={page} aria-label={original ? `تعديل منتج: ${title}` : "إضافة منتج"} data-testid="product-editor">
      <header className="pe-bar">
        <button type="button" className="admin-icon-button" aria-label="رجوع لجدول المنتجات" title="رجوع لجدول المنتجات" onClick={leave}><ArrowRight size={19} aria-hidden /></button>
        <div className="pe-title">
          <h2 tabIndex={-1} ref={heading}><bdi>{title}</bdi></h2>
          <small role="status" data-dirty={dirty || undefined}>{errors.size ? `فيه ${errors.size === 1 ? "حاجة محتاجة" : `${errors.size} حاجات محتاجة`} مراجعة`
            : dirty ? "فيه تعديلات لسه ما اتحفظتش" : original ? "كل حاجة محفوظة" : "اكتب الاسم والسعر واحفظ"}</small>
        </div>
        {original && isShown(original) && <a className="button secondary pe-view" href={`/products/${original.slug}`} target="_blank" rel="noreferrer">شوفه في المتجر</a>}
        <button type="button" className="button" data-action="save" onClick={submit} disabled={stale || busy}>
          <Check size={18} aria-hidden />{busy ? "جاري الحفظ…" : "حفظ"}
        </button>
      </header>
      {stale && <p role="alert" className="error">بيانات المتجر اتغيّرت من مكان تاني. انسخ تعديلاتك وارجع للقائمة وافتح المنتج من جديد.</p>}
      <nav className="pe-nav" aria-label="أجزاء المنتج">
        {(Object.keys(parts) as Part[]).map((part) => (
          <button type="button" key={part} data-error={errors.has(part) || undefined} onClick={() => goTo(part)}>{parts[part]}</button>
        ))}
      </nav>
      <div className="pe-grid">
        <div className="pe-main">
          <section className="panel" id="pe-basics">
            <h3>{parts.basics}</h3>
            {problem("basics")}
            <div className="pm-pair">
              <label className="field">اسم المنتج
                <input name="name" required maxLength={120} value={product.name} onChange={(e) => update({ name: e.target.value })} />
              </label>
              <label className="field">التصنيف
                <select name="categoryId" value={product.categoryId} onChange={(e) => update({ categoryId: e.target.value })}>
                  {config.categories.map((c) => <option key={c.id} value={c.id}>{c.name}{c.visible === false ? " (مخفي)" : ""}</option>)}
                </select>
              </label>
            </div>
            <label className="field">وصف قصير للعميل
              <textarea name="description" rows={3} maxLength={1500} value={product.description} onChange={(e) => update({ description: e.target.value })} />
            </label>
          </section>

          <section className="panel" id="pe-photos">
            <h3>{parts.photos}</h3>
            {problem("photos")}
            <MediaPicker scope="catalog" values={images}
              seoSlug={product.slug} seoName={product.name}
              onUpload={({ alt, index }) => { if (index === 0 && alt && !product.imageAlt) update({ imageAlt: alt }); }}
              onChange={([image = "", ...gallery]) => update({ image, gallery, imageAlt: image === product.image ? product.imageAlt : "",
                imageFocus: image === product.image ? product.imageFocus : undefined,
                sizeGuide: product.sizeGuide && gallery.includes(product.sizeGuide) ? product.sizeGuide : undefined })} />
            {images[0] && <CoverFocus image={images[0]} focus={product.imageFocus} onChange={(imageFocus) => update({ imageFocus })} />}
            {images.length > 1 && <label className="field">صورة فيها مقاسات مكتوبة؟
              <select name="sizeGuide" value={product.sizeGuide && images.indexOf(product.sizeGuide) > 0 ? product.sizeGuide : ""}
                onChange={(e) => update({ sizeGuide: e.target.value || undefined })}>
                <option value="">لأ، مفيش</option>
                {images.slice(1).map((image, index) => <option key={image} value={image}>الصورة رقم {index + 2}</option>)}
              </select>
              <small>اللي تختارها بس بتظهر للعميل باسم «دليل المقاس».</small>
            </label>}
          </section>

          <section className="panel" id="pe-choices">
            <h3>{parts.choices}</h3>
            {problem("choices")}
            <ProductChoices config={config} product={product} update={update} />
          </section>

          <section className="panel" id="pe-prices">
            <h3>{parts.prices}{waits && <span className="pm-status">مبدئية، محتاجة مراجعتك</span>}</h3>
            {original && isShown(original) && original.saleMode !== "quote" && waits && <div className="pm-row">
              <button type="button" className="button secondary" disabled={busy || dirty || stale} onClick={() => approve(original)}>اعتمد السعر ده</button>
              <small>{dirty ? "احفظ تعديلاتك الأول. لو غيّرت السعر هيتعتمد مع الحفظ." : "لو الأسعار دي مظبوطة زي ما هي."}</small>
            </div>}
            {problem("prices")}
            <PricingModeEditor config={config} product={product} update={update} />
            {product.saleMode === "detailed" && product.pricingMode === "fixed" && <ProductPrices config={config} product={product} update={update} />}
            {product.saleMode === "detailed" && <SizeField config={config} product={product} update={update} />}
            {product.listed && <details><summary>باقات قديمة (سعر ثابت لكل باقة)</summary><PackFields product={product} update={update} /></details>}
          </section>

          <details className="panel pe-more" id="pe-more" open={errors.has("more") || undefined}>
            <summary><h3>{parts.more}</h3><small>أسئلة شائعة، فيديو، جوجل، والنسخة الإنجليزية</small></summary>
            <div className="pm-stack">
              {problem("more")}
              <ProductDetailsEditor product={product} update={update} />
              <details>
                <summary>فيديو المنتج</summary>
                <ProductVideoField product={product} update={update} />
              </details>
              <details>
                <summary>جوجل والمشاركة</summary>
                <div className="pm-stack">
                  <small>كلها اختيارية. الفاضي بيتاخد من اسم المنتج ووصفه.</small>
                  <label className="field">العنوان في جوجل
                    <input name="seoTitle" maxLength={120} value={product.seoTitle || ""} onChange={(e) => update({ seoTitle: e.target.value })} />
                  </label>
                  <label className="field">الوصف في جوجل
                    <textarea name="seoDescription" rows={2} maxLength={300} value={product.seoDescription || ""} onChange={(e) => update({ seoDescription: e.target.value })} />
                  </label>
                  <label className="field">وصف صورة الغلاف
                    <input name="imageAlt" value={product.imageAlt || ""} maxLength={170} onChange={(e) => update({ imageAlt: e.target.value })} />
                    <small>جملة بتوصف اللي ظاهر في الصورة، لجوجل وللي مش بيشوف.</small>
                  </label>
                  <label className="field">كلام بيساعد البحث جوه الموقع
                    <textarea name="shortDescription" rows={2} maxLength={250} value={product.shortDescription || ""} onChange={(e) => update({ shortDescription: e.target.value })} />
                  </label>
                  {textFields(product, update, [["socialTitle", "عنوان المشاركة على فيسبوك وواتساب", 120], ["socialDescription", "وصف المشاركة", 300]])}
                </div>
              </details>
              <details>
                <summary>النسخة الإنجليزية</summary>
                <div className="pm-stack">
                  <small>صفحة المنتج الإنجليزي بتظهر لما تكتب الاسم والوصف بالإنجليزي.</small>
                  {textFields(product, update, [["englishName", "الاسم بالإنجليزي", 120], ["englishDescription", "الوصف بالإنجليزي", 800], ["seoTitleEn", "العنوان في جوجل بالإنجليزي", 120], ["seoDescriptionEn", "الوصف في جوجل بالإنجليزي", 300]])}
                </div>
              </details>
              <details data-section="identifiers">
                <summary>الرابط والتصنيفات الإضافية</summary>
                <div className="pm-stack">
                  <div className="pm-pair">
                    <label className="field">رابط المنتج
                      <input dir="ltr" name="slug" required maxLength={70} value={product.slug} onChange={(e) => update({ slug: e.target.value })} />
                      <small>{original ? "تغييره بيوقف الروابط القديمة اللي اتبعتت لعملاء." : "بيتعمل لوحده. لو هتغيّره اكتب إنجليزي صغير وأرقام وشرطات."}</small>
                    </label>
                    <label className="field">الكود الداخلي
                      <input dir="ltr" name="id" required={!original} readOnly={!!original} maxLength={70} value={product.id}
                        onChange={original ? undefined : (e) => update({ id: e.target.value })} />
                    </label>
                  </div>
                  {!!product.otherCategories.length && <div className="sadd-picked" role="group" aria-label="التصنيفات الإضافية">
                    {product.otherCategories.map((id) => {
                      const name = config.categories.find((item) => item.id === id)?.name ?? id;
                      return <button type="button" key={id} aria-label={`شيل ${name}`} onClick={() => update({ otherCategories: product.otherCategories.filter((item) => item !== id) })}>{name}<X aria-hidden size={15} /></button>;
                    })}
                  </div>}
                  <SearchAdd title="اعرضه في تصنيف تاني كمان" placeholder="ابحث في التصنيفات"
                    items={config.categories.filter((item) => item.id !== product.categoryId && !product.otherCategories.includes(item.id)).map((item) => ({ id: item.id, label: item.name }))}
                    onAdd={(id) => update({ otherCategories: [...product.otherCategories, id] })} />
                </div>
              </details>
              <details>
                <summary>صورة جاهزة من ملفات المتجر</summary>
                <form className="pm-stack" onSubmit={(event) => {
                  event.preventDefault();
                  const input = new FormData(event.currentTarget).get("photo");
                  if (typeof input === "string") update({ image: input, imageAlt: input === product.image ? product.imageAlt : "" });
                }}>
                  <label className="field">اسم ملف الصورة
                    <input dir="ltr" name="photo" required maxLength={70} pattern="(?!media-)[a-z0-9\-]+"
                      defaultValue={product.image.startsWith("media-") ? "" : product.image} key={product.image} />
                    <small>اسم ملف موجود في <bdi dir="ltr">/shop/</bdi> من غير <bdi>.webp</bdi>.</small>
                  </label>
                  <button type="submit" className="button secondary">استخدمها كغلاف</button>
                </form>
                <div className="pm-pair">
                  <Editor name="artwork" value={product.artwork} onChange={(value) => update({ artwork: value as Product["artwork"] })} />
                  <label className="field">لون الخلفية لو مفيش صورة
                    <input type="color" name="color" value={product.color} onChange={(e) => update({ color: e.target.value })} />
                  </label>
                </div>
              </details>
            </div>
          </details>
        </div>

        <aside className="pe-side" aria-label="حالة المنتج وشكله">
          <section className="panel">
            <label className="field">حالته في المتجر
              <select name="mode" value={current} onChange={(event) => {
                const key = event.target.value as keyof typeof modes;
                update({
                  active: key === "instant",
                  inquiries: key !== "draft",
                  hidden: key === "draft",
                  // The choice is the promise the customer sees, so it also
                  // decides between a price and a quote request.
                  ...(key === "inquiry" && { saleMode: "quote" as const }),
                  ...((key === "detailed" || key === "instant") && { saleMode: "detailed" as const }),
                });
              }}>
                {Object.entries(modes).map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}
              </select>
              <small>{modes[current].hint}</small>
            </label>
            <label className="field">وقت التنفيذ
              <input name="turnaroundText" maxLength={120} placeholder="مثلًا: 2–3 أيام عمل" value={product.turnaroundText || ""} onChange={(e) => update({ turnaroundText: e.target.value })} />
              <small>لو فاضي، العميل يشوف وقت التصنيف. ولو التصنيف كمان فاضي يشوف «الميعاد بنأكده معاك».</small>
            </label>
          </section>
          <section className="panel">
            <h3>العميل هيشوف</h3>
            <ProductPreview product={product} config={config} />
            {featured.includes(product.id) && <small>المنتج ده معروض في الصفحة الرئيسية.</small>}
            {product.active && waits && <small>سعر المنتج لسه محتاج اعتمادك من «مراجعة الأسعار».</small>}
          </section>
        </aside>
      </div>
    </section>
  );
}

function textFields(product: Product, update: ProductFields["update"],
  fields: ["socialTitle" | "socialDescription" | "englishName" | "englishDescription" | "seoTitleEn" | "seoDescriptionEn", string, number][]) {
  return fields.map(([key, label, max]) => {
    const shared = {
      name: key, maxLength: max, value: product[key] || "", dir: key.startsWith("social") ? "auto" as const : "ltr" as const,
      onChange: (event: { target: { value: string } }) => update({ [key]: event.target.value }),
    };
    return <label className="field" key={key}>{label}{max > 120 ? <textarea rows={2} {...shared} /> : <input {...shared} />}</label>;
  });
}
