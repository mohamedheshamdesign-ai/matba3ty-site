"use client";
import { isPrelaunch } from "@/lib/prelaunch";
import { StagingMessage } from "./staging-message";
import { debugEvent } from "@/lib/staging";
import Link from "next/link";
import Image from "next/image";
import type { HomeContent } from "@/lib/home-content";
import { firstLine, Options } from "./options";
import { ArtworkCheck } from "./artwork-check";
import { useEffect, useId, useRef, useState } from "react";
import {
  description,
  type Listing,
  catalogFilter, isQuotePath, minimumQuantity, searchQuantity,
  printIndex,
  purposes,
  uses,
} from "@/lib/discovery";
import {
  ArrowUpLeft,
  ShoppingBag,
  Menu,
  X,
  Search,
  ChevronLeft,
  ClipboardList,
  Calculator,
  FileCheck,
} from "lucide-react";
import type { PublicCatalog } from "@/lib/pricing";
import { lineSchema, type LineInput } from "@/lib/schema";
import { uploadFile, egp } from "@/lib/client";
import { quoteLink } from "@/lib/quote-handoff";

export type CartItem = LineInput & {
  key: string;
  name: string;
  options: string;
  fileName: string;
  confirmedIn?: string;
  price: string;
};
export function cartSnapshot(): CartItem[] | null {
  try {
    const items = JSON.parse(localStorage.getItem("mt_cart") ?? "[]");
    if (!Array.isArray(items) || items.length > 20 || !items.every(i =>
      lineSchema.safeParse(i).success && typeof i.key === "string" && i.key &&
      typeof i.name === "string" && typeof i.options === "string" &&
      typeof i.fileName === "string" && typeof i.price === "string" &&
      (i.confirmedIn === undefined || typeof i.confirmedIn === "string")
    ) || new Set(items.map(i => i.key)).size !== items.length) return null;
    return items;
  } catch {
    return null;
  }
}
export const readCart = () => cartSnapshot() ?? [];
export const supportsCartLock = () => typeof navigator !== "undefined" && typeof navigator.locks?.request === "function";

// Keep the critical section synchronous. Never wait for a network request under the lock.
export async function updateCart(change: (current: CartItem[]) => CartItem[]) {
  const commit = () => {
    const current = cartSnapshot();
    if (!current) throw new Error("تعذّر قراءة السلة المحفوظة. راجع السلة الأول.");
    const next = change(current);
    if (new Set(next.map(item => item.key)).size !== next.length) throw new Error("راجع البنود المكررة في السلة.");
    localStorage.setItem("mt_cart", JSON.stringify(next));
    window.dispatchEvent(new Event("cart-change"));
    return next;
  };
  // Older browsers retain single-tab editing, with a warning at checkout.
  return supportsCartLock() ? navigator.locks.request("mt_cart", commit) : commit();
}

type SearchItems = ReturnType<typeof printIndex>;

function productPath(item: SearchItems[number], query: string) {
  const quantity = item.instant && searchQuantity(query, item);
  return `/products/${item.slug}${quantity ? `?qty=${quantity}` : ""}`;
}

function CatalogSearch({
  catalog,
  query,
  items,
}: {
  catalog: PublicCatalog;
  query: string;
  items?: SearchItems;
}) {
  const [draft, setDraft] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const suggestions: SearchItems = [];
  if (draft.trim().length >= 2) {
    const include = catalogFilter(draft);
    for (const item of items ?? printIndex(catalog)) {
      if (include(item)) suggestions.push(item);
      if (suggestions.length === 4) break;
    }
  }

  return (
    <form
      role="search"
      action="/#products"
      className="catalog-search relative"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setDraft("");
      }}
      onKeyDown={(event) => {
        if (!suggestions.length || event.nativeEvent.isComposing) return;
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          input.current?.focus();
          setDraft("");
          return;
        }
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        const links = Array.from(event.currentTarget.querySelectorAll("a"));
        const index = links.findIndex((link) => link === event.target);
        if (index < 0 && event.target !== input.current) return;
        event.preventDefault();
        const next = event.key === "ArrowDown" ? index + 1 : index < 0 ? links.length - 1 : index - 1;
        (links[next] ?? input.current)?.focus();
      }}
    >
      <input
        ref={input}
        name="q"
        type="search"
        defaultValue={query}
        aria-label="ابحث عن مطبوعات"
        aria-controls={suggestions.length ? id : undefined}
        aria-describedby={`${id}-hint`}
        autoComplete="off"
        placeholder="ابحث: كروت، فلاير، استيكر…"
        maxLength={80}
        onFocus={(event) => setDraft(event.currentTarget.value)}
        onChange={(event) => setDraft(event.currentTarget.value)}
      />
      <button aria-label="بحث">
        <Search size={21} />
      </button>
      <span id={`${id}-hint`} className="sr-only" aria-live="polite">
        {suggestions.length > 0 &&
          `اقتراحات البحث: ${suggestions.length}. استخدم السهم لأسفل للتنقل بينها.`}
      </span>
      {draft.trim().length >= 2 && suggestions.length === 0 && (
        <ul id={id} aria-label="اقتراحات البحث" className="absolute inset-x-0 top-full z-10 mt-2 rounded-lg bg-[var(--ink)] p-2 text-white shadow-[var(--lift)]">
          <li className="flex min-h-11 items-center px-3 py-2">مفيش اقتراحات — دوس بحث وجرّب كلمة أقصر</li>
        </ul>
      )}
      {suggestions.length > 0 && (
        <ul
          id={id}
          aria-label="اقتراحات البحث"
          className="absolute inset-x-0 top-full z-10 mt-2 max-h-[45dvh] overflow-y-auto rounded-lg bg-[var(--ink)] p-2 text-white shadow-[var(--lift)]"
        >
          {suggestions.map((item) => (
            <li key={item.id}>
              <Link
                href={productPath(item, draft)}
                prefetch={false}
                className="flex min-h-11 items-center justify-between gap-2 px-3 py-2 hover:bg-white/10 focus-visible:bg-white/10"
                onMouseDown={(event) => event.preventDefault()}
              >
                <bdi className="[overflow-wrap:anywhere]">{item.name}</bdi>
                <small className="shrink-0">
                  {item.instant ? "احسب السعر" : catalog.requestsOpen ? "اطلب عرض سعر" : "تصفح المنتج"}
                  {item.instant && searchQuantity(draft,item) && <> · <bdi>{searchQuantity(draft,item)}</bdi> قطعة</>}
                </small>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}

export function Header({
  catalog,
  query = "",
  searchItems,
}: {
  catalog: PublicCatalog;
  query?: string;
  searchItems?: SearchItems;
}) {
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(0);
  const menu = useRef<HTMLButtonElement>(null);
  const navigation = useRef<HTMLElement>(null);
  useEffect(() => {
    if (open) navigation.current?.querySelector("a")?.focus();
  }, [open]);
  useEffect(() => {
    const update = () => setCount(readCart().length);
    const timer = window.setTimeout(update, 0);
    window.addEventListener("cart-change", update);
    window.addEventListener("storage", update);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("cart-change", update);
      window.removeEventListener("storage", update);
    };
  }, []);
  return (
    <>
      <a className="skip" href="#main">
        انتقل للمحتوى
      </a>
      {catalog.demo && (catalog.settings.home || !catalog.settings.banner) && <div className="announcement">نسخة تجريبية ببيانات وأسعار غير معتمدة. لا تستخدم بيانات حقيقية.</div>}
      {catalog.settings.banner && (
        <div className="announcement">{catalog.settings.home?.announcementLink && (catalog.requestsOpen || !isQuotePath(catalog.settings.home.announcementLink)) ? <Link href={catalog.settings.home.announcementLink}>{catalog.settings.banner}</Link> : !catalog.requestsOpen && catalog.settings.home?.announcementLink && isQuotePath(catalog.settings.home.announcementLink) ? "استقبال الطلبات متوقف مؤقتًا. تصفح المنتجات متاح." : catalog.settings.banner}</div>
      )}
      <header
        className="site-header"
        onBlur={(event) => {
          if (open && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && open) {
            setOpen(false);
            menu.current?.focus();
          }
        }}
      >
        <div className="container header-row">
          <Link href="/" className="wordmark" aria-label="مطبعتي الرئيسية">
            <Image
              src="/shop/logo-white.svg"
              alt="مطبعتي"
              width={114}
              height={47}
              priority
            />
          </Link>
          <CatalogSearch catalog={catalog} query={query} items={searchItems} />
          <nav
            ref={navigation}
            id="shop-menu"
            onClick={() => setOpen(false)}
            className={open ? "nav open" : "nav"}
            aria-label="القائمة الرئيسية"
          >
            <Link href="/#products" onClick={() => setOpen(false)}>
              كل المطبوعات
            </Link>
            {catalog.requestsOpen && <Link href="/quote">طلب عرض سعر</Link>}
            <Link href="/track">تتبّع طلبك</Link>
            <Link href="/guide">دليل الطباعة</Link>
          </nav>
          <div className="row">
            <Link className="mobile-track" href="/track">تتبّع طلبك</Link>
            <Link className="bag" href="/cart" aria-label={count > 0 ? `سلة المشتريات، ${count} بند` : "سلة المشتريات"}>
              <ShoppingBag size={21} />
              <span>السلة</span>
              {count > 0 && <b>{count}</b>}
            </Link>
            <button
              type="button"
              className="menu-button"
              ref={menu}
              aria-controls="shop-menu"
              onClick={() => setOpen(!open)}
              aria-expanded={open}
              aria-label={open ? "إغلاق القائمة" : "فتح القائمة"}
            >
              {open ? <X /> : <Menu />}
            </button>
          </div>
        </div>
      </header>
    </>
  );
}
export function Footer({ catalog }: { catalog: PublicCatalog }) {
  return (
    <footer className="footer">
      <div className="container grid footer-grid">
        <div>
          <Link href="/" className="wordmark">
            <Image src="/shop/logo-white.svg" alt="مطبعتي" width={114} height={47} />
          </Link>
          <p>{catalog.settings.home?.footer ?? "أفكارك تستاهل تطلع للنور. وإحنا نطبعها على ذوقك."}</p>
          {catalog.settings.home?.social && <a href={catalog.settings.home.social}>تابعنا ↖</a>}
        </div>
        <div>
          <h3>خلّينا نساعدك</h3>
          <Link href="/guide">تجهيز ملفات الطباعة</Link>
          <Link href="/track">تتبّع الطلب</Link>
          <Link href="/policies">الشحن وسياسة الطلبات</Link>
        </div>
        <div>
          <h3>على تواصل</h3>
          <StagingMessage channel="whatsapp" />
          <StagingMessage channel="email" />
          {catalog.settings.whatsapp && (
            <a href={`https://wa.me/${catalog.settings.whatsapp}`}>
              كلّمنا واتساب ↖
            </a>
          )}
          {catalog.settings.email && (
            <a href={`mailto:${catalog.settings.email}`}>
              {catalog.settings.email}
            </a>
          )}
          <Link href="/contact">طرق التواصل</Link>
          <p>{catalog.settings.address}</p>
        </div>
        <div>
          <Link href="/about">عن مطبعتي</Link>
          <Link href="/en" lang="en">
            English guide
          </Link>
          <Link href="/install">تثبيت التطبيق</Link>
          <Link href="/admin">دخول الإدارة</Link>
        </div>
      </div>
      <div className="container copyright">
        © {new Date().getFullYear()} مطبعتي. كل الحقوق محفوظة.
      </div>
    </footer>
  );
}
export function Artwork({
  kind = "cards",
  image,
  color = "#eacbde",
  hero = false,
  thumbnail = false,
  eager = false,
  alt = "",
}: {
  kind?: string;
  image?: string;
  color?: string;
  hero?: boolean;
  thumbnail?: boolean;
  eager?: boolean;
  alt?: string;
}) {
  if (!image) return <div className="artwork missing-photo">الصورة غير متاحة</div>;
  return (
    <div
      className={`artwork art-${kind} ${hero ? "hero-art" : ""}`}
      style={{ backgroundColor: color }}
      aria-hidden={!alt}
    >
      <Image
        fill
        src={image.startsWith("media-") ? `/api/v1/media/${image}` : `/shop/${image}.webp`}
        unoptimized={image?.startsWith("media-")}
        alt={alt}
        fetchPriority={eager || hero ? "high" : "auto"}
        sizes={
          thumbnail ? "(max-width:700px) 46vw, (max-width:1000px) 22vw, 288px" : hero
            ? "(max-width:700px) 95vw, 560px"
            : "(max-width:700px) 70vw, 460px"
        }
        loading={eager || hero ? "eager" : "lazy"}
      />
      {hero && (
        <span className="registration">
          <i />
          <i />
          <i />
          <i />
        </span>
      )}
    </div>
  );
}
function coverAlt(product: Listing) {
  return "imageAlt" in product && typeof product.imageAlt === "string"
    ? product.imageAlt.trim()
    : "";
}

function Samples({ catalog, content }: { catalog: PublicCatalog; content?:HomeContent }) {
  const items = printIndex(catalog);
  const samples = content ? content.featured.flatMap(id=>items.filter(p=>p.id===id)).slice(0,content.count) : [
    ["business-cards", "printing-business-cards"],
    ["flyers", "printing-flyers"],
    ["printing-stickers"],
    ["printing-presentation-folders"],
  ].flatMap((ids) => ids.flatMap((id) => items.filter((p) => p.id === id)).slice(0, 1));
  if (content && !samples.length) return null;
  if (!samples.length)
    return (
      <Artwork
        hero
        image="printing-presentation-folders"
        alt="نموذج حافظة مستندات مطبعتي"
      />
    );
  return (
    <nav className="sample-index" aria-label="اختار مطبوعاتك">
      {samples.map((sample, index) => (
        <Link key={sample.id} href={`/products/${sample.slug}`}>
          <Artwork
            thumbnail
            eager={index === 0}
            kind={sample.artwork}
            image={sample.image}
            alt={coverAlt(sample)}
          />
          <span>
            <strong>{sample.name}</strong>
            <small>{sample.instant ? "احسب السعر" : catalog.requestsOpen ? "اطلب عرض سعر" : "تصفح المنتج"}<ArrowUpLeft size={16} aria-hidden="true" /></small>
          </span>
        </Link>
      ))}
    </nav>
  );
}
export function HomePreview({catalog,content:c}:{catalog:PublicCatalog;content:HomeContent}) {
  const items=printIndex(catalog);
  const safe=(href:string)=>(!catalog.requestsOpen&&isQuotePath(href)) || (href.startsWith("/products/")&&!items.some(p=>href===`/products/${p.slug}`))?"/#products":href;
  return <div className="home-content">{c.order.map(section=>{
    if(c.hidden.includes(section))return null;
    if(section==="hero")return <div className="sample-stage" key={section}><section className="container hero print-counter">
      <div className="hero-copy"><h1>{c.headline}</h1><p>{c.description}</p>
        <div className="row"><Link href={safe(c.link)} className="button">{!catalog.requestsOpen&&isQuotePath(c.link)?"تصفح المطبوعات":c.button}<ChevronLeft size={21}/></Link>
        {c.secondary&&(catalog.requestsOpen||!isQuotePath(c.secondaryLink))&&<Link href={safe(c.secondaryLink)} className="button secondary"><ClipboardList size={20}/>{c.secondary}</Link>}</div>
      </div>{c.heroImage && <Artwork eager image={c.heroImage} alt={c.headline}/>}
    </section></div>;
    if(section==="featured")return <div className="sample-stage" key={section}><section className="container print-featured">{c.featuredTitle&&<h2>{c.featuredTitle}</h2>}<Samples catalog={catalog} content={c}/></section></div>;
    if(section==="categories")return <section key={section} className="container home-band"><h2>{c.categoryTitle}</h2><div className="row">{c.categories.map(id=>{
      const category=catalog.categories.find(x=>x.id===id);
      const product=items.find(p=>p.categoryId===id||p.otherCategories.includes(id));
      return category&&product?<Link key={id} className="button secondary" href={`/?category=${id}#products`}>{category.name}</Link>:null;
    })}</div></section>;
    if(section==="promo")return !catalog.requestsOpen&&isQuotePath(c.promoLink)
      ? <section key={section} className="container home-band home-promo" role="status"><div><h2>استقبال الطلبات متوقف مؤقتًا</h2><p>تقدر تتصفح المنتجات وترجع لنا بعدين.</p><Link className="text-link" href="/#products">تصفح المطبوعات</Link></div></section>
      : <Link key={section} className="container home-band home-promo" href={safe(c.promoLink)}>{c.promoImage&&<Artwork image={c.promoImage}/>}<div><h2>{c.promoTitle} ↖</h2><p>{c.promoText}</p></div></Link>;
    if(section==="steps")return <section key={section} className="container home-band"><h2>{c.stepsTitle}</h2><ol className="steps">{c.steps.map((step,i)=><li key={i}><b>{String(i+1).padStart(2,"0")}</b><p>{step}</p></li>)}</ol></section>;
    return <section key={section} className="container home-band"><h2>{c.faqTitle}</h2>{c.faq.map((item,i)=><details key={i}><summary>{item.question}</summary><p>{item.answer}</p></details>)}</section>;
  })}</div>;
}

function ProductGuide({ items, requestsOpen }: { items: ReturnType<typeof printIndex>; requestsOpen: boolean }) {
  const groups = purposes
    .map((p) => ({ ...p, options: items.filter((i) => p.ids.includes(i.id)) }))
    .filter((p) => p.options.length);
  const [choice, setChoice] = useState(0);
  const group = groups[choice];
  if (!group) return null;
  return (
    <details className="purpose-guide">
      <summary>مش متأكد تختار إيه؟ قارن حسب الاستخدام</summary>
      <div role="group" aria-label="هدف الطباعة" className="row">
        {groups.map((p, index) => (
          <button
            key={p.name}
            type="button"
            aria-pressed={index === choice}
            onClick={() => setChoice(index)}
          >
            {p.name}
          </button>
        ))}
      </div>
      <div aria-live="polite">
        {group.options.map((item) => (
          <Link key={item.id} href={`/products/${item.slug}`}>
            <strong>{item.name}</strong>
            <span>{uses[item.id]}</span>
            <b>
              {item.instant ? "احسب السعر" : requestsOpen ? "اطلب عرض سعر" : "تصفح المنتج"}
              <ChevronLeft size={16} />
            </b>
          </Link>
        ))}
      </div>
      {requestsOpen && <Link className="text-link" href="/quote">محتاج مساعدة في حاجة تانية؟ اوصف لنا فكرتك</Link>}
    </details>
  );
}
export function Home({
  catalog,
  category,
  query,
}: {
  catalog: PublicCatalog;
  category?: string;
  query: string;
}) {
  const [mode, setMode] = useState("all");
  const [sort, setSort] = useState("default");
  const all = printIndex(catalog);
  const categories = catalog.categories.filter((c) =>
    all.some((p) => p.categoryId === c.id || p.otherCategories.includes(c.id)),
  );
  const searchItems = all.filter(
    (item) =>
      (!category ||
        item.categoryId === category ||
        item.otherCategories.includes(category)) &&
      (mode === "all" || (mode === "instant") === item.instant),
  );
  if (sort === "name")
    searchItems.sort((a, b) => a.name.localeCompare(b.name, "ar"));
  const minimums = new Map<string, number>();
  for (const item of searchItems) {
    const minimum = minimumQuantity(item);
    if (item.instant && minimum !== undefined) minimums.set(item.id, minimum);
  }
  if (sort === "minimum") {
    searchItems.sort(
      (a, b) =>
        (minimums.get(a.id) ?? Number.MAX_SAFE_INTEGER) -
        (minimums.get(b.id) ?? Number.MAX_SAFE_INTEGER),
    );
  }
  const products = searchItems.filter(catalogFilter(query));
  const filtered = !!(category || query);
  return (
    <>
      <Header catalog={catalog} query={query} searchItems={searchItems} />
      <main id="main">
        {!filtered && (catalog.settings.home ? <HomePreview catalog={catalog} content={catalog.settings.home}/> : (
          <div className="sample-stage">
            <section className="container hero print-counter">
              <div className="hero-copy">
                <h1>{catalog.demo ? "عايز تطبع إيه؟" : catalog.settings.headline}</h1>
                <p>
                  {catalog.demo
                    ? "اختار مطبوعاتك وحدّد الكمية عشان تحسب السعر بالجنيه. محتار في المقاس أو الخامة؟ ابعت لنا فكرتك للتسعير."
                    : catalog.settings.description}
                </p>
                {!catalog.requestsOpen && <p className="notice" role="status">استقبال طلبات الطباعة متوقف مؤقتًا. تقدر تتصفح المنتجات.</p>}
                <div className="row">
                  <Link href="#products" className="button">
                    كل المطبوعات <ChevronLeft size={21} />
                  </Link>
                  {catalog.requestsOpen && <Link href="/quote" className="button secondary">
                    <ClipboardList size={20} /> اطلب عرض سعر
                  </Link>}
                </div>
              </div>
              <Samples catalog={catalog} />
            </section>
          </div>
        ))}
        <section className="section container" id="products">
          <div className="row between section-heading">
            <div>
              {filtered ? (
                <h1 className="page-title">
                  {query ? (
                    <>
                      نتائج البحث عن «<bdi>{query}</bdi>»
                    </>
                  ) : (
                    categories.find((c) => c.id === category)?.name ||
                    "المطبوعات"
                  )}
                </h1>
              ) : (
                catalog.settings.home?.hidden.includes("hero") ? <h1>اطبع كل حاجة من مكان واحد</h1> : <h2>كل المطبوعات</h2>
              )}
              <p role="status">
                {products.length} نتيجة · اختار منتج عشان تشوف التفاصيل
              </p>
            </div>
            <div className="filters">
              <select
                aria-label="طريقة التسعير"
                value={mode}
                onChange={(e) => setMode(e.target.value)}
              >
                <option value="all">كل طرق التسعير</option>
                {catalog.products.length > 0 && <option value="instant">سعر فوري</option>}
                {catalog.requestsOpen && <option value="request">عرض سعر</option>}
              </select>
              <select
                aria-label="ترتيب المنتجات"
                value={sort}
                onChange={(e) => setSort(e.target.value)}
              >
                <option value="default">ترتيب المطبعة</option>
                <option value="name">حسب الاسم</option>
                <option value="minimum">أقل كمية أولًا</option>
              </select>
            </div>
          </div>
          <div className="browse-tools">
          <details className="category-menu">
            <summary>التصنيف: {categories.find((item) => item.id === category)?.name || "كل التصنيفات"} ⌄</summary>
            <nav className="category-tabs" aria-label="تصنيف المطبوعات">
            <Link
              href="/#products"
              aria-current={!filtered ? "page" : undefined}
            >
              الكل
            </Link>
            {categories.map((item) => (
              <Link
                key={item.id}
                href={`/?category=${item.id}#products`}
                aria-current={category === item.id ? "page" : undefined}
              >
                {item.name}
              </Link>
            ))}
            </nav>
          </details>
          <ProductGuide items={all} requestsOpen={catalog.requestsOpen} />
          </div>
          <div className="product-grid">
            {!products.length && (
              <div className="panel stack no-results">
                <strong>
                  مفيش مطبوعات مطابقة. جرّب كلمة أقصر أو غيّر التصنيف.
                </strong>
                <Link
                  href="/#products"
                  className="button secondary"
                  onClick={() => setMode("all")}
                >
                  عرض كل المنتجات
                </Link>
                {catalog.requestsOpen && <Link className="text-link" href="/quote">
                  اوصف لنا اللي محتاجه
                </Link>}
              </div>
            )}
            {products.map((product, index) => (
              <Link
                className="product-card"
                href={productPath(product, query)}
                key={product.id}
              >
                <div className="product-picture">
                  <Artwork
                    eager={filtered && index === 0}
                    kind={product.artwork}
                    color={product.color}
                    image={product.image}
                    alt={coverAlt(product)}
                  />
                </div>
                <h3>{product.name}</h3>
                <p>
                  {minimums.has(product.id) && (
                    <>من <bdi>{minimums.get(product.id)}</bdi> قطعة · </>
                  )}
                  {product.shortDescription || description(product, catalog)}
                </p>
                <span className={product.instant ? "product-badge instant" : "product-badge manual"}>
                  {product.instant ? (isPrelaunch() ? "سعر تقديري" : "سعر فوري") : "السعر بعد المراجعة"}
                </span>
                <span
                  className={
                    product.instant ? "product-cta" : "product-cta manual"
                  }
                >
                  {product.instant ? (
                    <>
                      <Calculator size={17} /> احسب السعر
                      {searchQuantity(query,product) && <> لـ <bdi>{searchQuantity(query,product)}</bdi> قطعة</>}
                    </>
                  ) : (
                    <>
                      <ClipboardList size={17} /> {catalog.requestsOpen ? "اطلب عرض سعر" : "تصفح المنتج"}
                    </>
                  )}
                </span>
              </Link>
            ))}
          </div>
        </section>
        {catalog.requestsOpen && (filtered || !catalog.settings.home) && <section className="container why-section">
          <div>
            <div className="eyebrow">بسيطة من أولها لآخرها</div>
            <h2>من الملف للمطبعة</h2>
            <Link href="/guide" className="text-link">
              دليلك لملف طباعة مظبوط ↖
            </Link>
          </div>
          <ol className="steps">
            <li>
              <b>01</b>
              <div>
                <h3>على اختيارك</h3>
                <p>اختار المواصفات وشوف السعر أو اطلب تسعير من الفريق.</p>
              </div>
            </li>
            <li>
              <b>02</b>
              <div>
                <h3>بتصميمك أنت</h3>
                <p>ارفع ملفك، وفريقنا يراجعه قبل دخول الطباعة.</p>
              </div>
            </li>
            <li>
              <b>03</b>
              <div>
                <h3>اعتمد المعاينة</h3>
                <p>تابع طلبك وراجع النسخة النهائية قبل ما نبدأ الطباعة.</p>
              </div>
            </li>
          </ol>
        </section>}
      </main>
      <Footer catalog={catalog} />
    </>
  );
}
export function StoreFrame({
  catalog,
  children,
}: {
  catalog: PublicCatalog;
  children: React.ReactNode;
}) {
  return (
    <>
      <Header catalog={catalog} />
      <main id="main" className="container section">
        {children}
      </main>
      <Footer catalog={catalog} />
    </>
  );
}
export function ProductPhotos({product}:{product:Listing}) {
  const [active,setActive]=useState(0);
  const images=[product.image,...(product.gallery??[])].filter(Boolean);
  const alt = active === 0 ? coverAlt(product) || product.name : product.name;
  return <><Artwork eager alt={alt} kind={product.artwork} color={product.color} image={images[active]}/>
    {images[active] && <a className="text-link inspect-sample" href={images[active].startsWith('media-') ? `/api/v1/media/${images[active]}` : `/shop/${images[active]}.webp`} target="_blank" rel="noopener">عرض الصورة بحجم أكبر ↖</a>}
    {images.length>1 && <div className="gallery">{images.map((image,index)=><button type="button" key={index} aria-pressed={index===active} aria-label={`صورة ${index+1}`} onClick={()=>setActive(index)}><Artwork thumbnail image={image} kind={product.artwork}/></button>)}</div>}
  </>;
}

export function ProductBuilder({
  catalog,
  product,
  quantity,
}: {
  catalog: PublicCatalog;
  product: PublicCatalog["products"][number];
  quantity?: number;
}) {
  const [line, setLine] = useState<LineInput>(() => {
    const initial = firstLine(product);
    return quantity ? { ...initial, quantity } : initial;
  });
  const [quote, setQuote] = useState<{
    price: string;
    unitPrice: string;
    options: string;
  } | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [fileName, setFileName] = useState("");
  const [uploadId, setUploadId] = useState<string>();
  const [file, setFile] = useState<File>();
  const [failedFile, setFailedFile] = useState<File>();
  const [invalidDrop, setInvalidDrop] = useState(false);
  const [priceError, setPriceError] = useState("");
  const [note, setNote] = useState("");
  const size = catalog.sizes.find((s) => s.id === line.sizeId);
  const paper = catalog.papers.find((p) => p.id === line.paperId);
  const [percent, setPercent] = useState(0);
  const [added, setAdded] = useState(false);
  function change(next: LineInput) {
    setLine(next);
    setQuote(null);
    setAdded(false);
    setPriceError("");
  }
  function calculate() {
    setQuote(null);
    setPriceError("");
    setRefresh((previous) => previous + 1);
  }
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/v1/quote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(line),
          signal: controller.signal,
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error);
        if (!controller.signal.aborted) setQuote(result);
      } catch (error) {
        if (!controller.signal.aborted) {
          setQuote(null);
          setPriceError(
            error instanceof TypeError
              ? "تعذّر الاتصال. جرّب تاني."
              : (error as Error).message,
          );
        }
      }
    }, 350);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [line, refresh]);
  async function upload(file?: File) {
    if (!file || busy) return;
    setInvalidDrop(false);
    setFailedFile(undefined);
    setBusy(true);
    setError("");
    try {
      setAdded(false);
      setPercent(0);
      const result = await uploadFile(file, "design", setPercent);
      setUploadId(result.id);
      setFile(file);
      setFileName(result.name);
    } catch (error) {
      setFailedFile(file);
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <StoreFrame catalog={catalog}>
      <div className="breadcrumb">
        <Link href="/">الرئيسية</Link> /{" "}
        <Link href="/#products">المطبوعات</Link> / {product.name}
        {product.englishName && product.englishDescription && <> · <Link lang="en" dir="ltr" href={`/en/products/${product.slug}`}>English</Link></>}
      </div>
      <div className="grid two product-detail print-config">
        <div className="product-sample">
          <ProductPhotos product={product}/>
        </div>
        <div className="stack config-fields">
          <div className="config-heading">
            <div className="eyebrow">
              {isPrelaunch() ? "سعر تقديري حسب اختيارك" : product.listed ? "سعر الباقة" : "تسعير فوري حسب اختيارك"}
            </div>
            <h1 className="page-title">{product.name}</h1>
            <p className="muted">{description(product, catalog)}</p>
          </div>
          <div className="quote-box job-price">
            <div aria-live="polite" aria-atomic="true">
              {quote ? (
                <>
                  <div className="price-row">
                    <strong>{isPrelaunch() ? `التقدير · ${line.quantity} قطعة` : product.listed ? "إجمالي الباقة" : `إجمالي ${line.quantity} قطعة`}</strong>
                    <bdi className="price">{egp(quote.price)}</bdi>
                  </div>
                  {isPrelaunch() && <p className="muted">سعر تقديري حسب الاختيارات — يحتاج تأكيد صاحب المطبعة.</p>}
                  <p>{quote.options}</p>
                  <p className="muted">
                    {!product.listed && <><bdi>{egp(quote.unitPrice)}</bdi> للقطعة · </>}
                    {isPrelaunch() ? "تقدير التوصيل يحتاج تأكيد صاحب المطبعة" : "الشحن بيتحسب عند الطلب"}
                  </p>
                </>
              ) : (
                <p>{priceError || "جاري حساب السعر…"}</p>
              )}
            </div>
            {priceError && <button className="button secondary" onClick={calculate}>إعادة حساب السعر</button>}
            {catalog.settings.minimumOrder !== undefined && <small>الحد الأدنى لإجمالي المطبوعات في السلة <bdi>{egp(catalog.settings.minimumOrder)}</bdi></small>}
          </div>
          <details>
            <summary>{isPrelaunch() ? "تقدير التوصيل حسب المحافظة" : "الشحن حسب المحافظة"}</summary>
            {catalog.shipping.map((s) => <p key={s.id}>{s.name} · {egp(s.fee)}{isPrelaunch() ? " (تقديري)" : ""}</p>)}
            <p>موعد التسليم بيتأكد بعد مراجعة الطلب. لو منطقتك مش موجودة اطلب عرض سعر.</p>
          </details>
          <Options product={product} line={line} change={change} />
          {!product.listed && (
            <div className="grid two">
              {(
                [
                  [
                    "sizeId",
                    "المقاس",
                    catalog.sizes.filter((item) =>
                      product.sizeIds.includes(item.id),
                    ),
                  ],
                  [
                    "paperId",
                    "نوع الورق",
                    catalog.papers.filter((item) =>
                      product.paperIds.includes(item.id),
                    ),
                  ],
                ] as const
              ).map(([key, label, items]) => (
                <label className="field" key={key}>
                  {label}
                  <select
                    value={line[key]}
                    onChange={(event) =>
                      change({ ...line, [key]: event.target.value })
                    }
                  >
                    {items.map((item) => (
                      <option value={item.id} key={item.id}>
                        {item.name}
                        {"gsm" in item ? ` · ${item.gsm} جم/م²` : ""}
                      </option>
                    ))}
                  </select>
                  {key === "paperId" && (
                    <small className="muted">
                      الجرام وزن المتر المربع، مش سُمك الورق.
                    </small>
                  )}
                </label>
              ))}
              <label className="field">
                الطباعة
                <select
                  value={line.sides}
                  onChange={(event) =>
                    change({
                      ...line,
                      sides: Number(event.target.value) as 1 | 2,
                    })
                  }
                >
                  {product.sides.map((value) => (
                    <option value={value} key={value}>
                      {value === 2 ? "وش وضهر" : "وش واحد"}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                الكمية
                <select
                  value={line.quantity}
                  onChange={(event) =>
                    change({ ...line, quantity: Number(event.target.value) })
                  }
                >
                  {product.quantities.map((value) => (
                    <option key={value} value={value}>
                      {value} قطعة
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          {paper && (
            <details className="advice">
              <summary>إزاي أختار الورق والتشطيب؟</summary>
              <p>
                الجرام هو وزن متر مربع. الورق الأثقل من نفس النوع غالبًا أمتن.
                الأخف مناسب للتوزيع والأثقل بيدي إحساس أقوى في الإيد.
              </p>
              {product.finishingIds.includes("matte") && (
                <p>
                  السلوفان المط طبقة بتقلل انعكاس الضوء. لو هتكتب على الورق
                  بالقلم اسألنا قبل اختياره.
                </p>
              )}
              {product.finishingIds.includes("rounded") && (
                <p>
                  الزوايا الدائرية بتشيل حدة الأطراف. سيب مساحة كفاية حوالين
                  الكلام.
                </p>
              )}
            </details>
          )}
          <fieldset
            className="finish-options"
            hidden={product.listed || !product.finishingIds.length}
          >
            <legend>اللمسة الأخيرة</legend>
            {catalog.finishing
              .filter((item) => product.finishingIds.includes(item.id))
              .map((item) => (
                <label key={item.id}>
                  <input
                    type="checkbox"
                    checked={line.finishingIds.includes(item.id)}
                    onChange={(event) =>
                      change({
                        ...line,
                        finishingIds: event.target.checked
                          ? [...line.finishingIds, item.id]
                          : line.finishingIds.filter(
                              (value) => value !== item.id,
                            ),
                      })
                    }
                  />{" "}
                  {item.name}
                </label>
              ))}
          </fieldset>
            <div className="config-total" aria-hidden="true">
              <span>{isPrelaunch() ? `التقدير الإجمالي · ${line.quantity} قطعة` : product.listed ? "سعر الباقة" : `إجمالي ${line.quantity} قطعة`}</span>
              <bdi>{quote ? egp(quote.price) : priceError ? "راجع الاختيارات" : "جاري الحساب…"}</bdi>
            </div>
            <div className="quote-help">
              <span>محتاج مقاس مختلف أو لسه معندكش تصميم؟</span>
              <Link
                className="text-link"
                prefetch={false}
                href={quoteLink(line)}
              >
                <ClipboardList size={19} aria-hidden="true" /> اطلب عرض سعر
                بالمواصفات دي
              </Link>
              {(file || note || busy || failedFile) && (
                <small>الملف وملاحظات التصميم مش هيتنقلوا لطلب التسعير.</small>
              )}
            </div>
          <div className="file-tips"><FileCheck/><p>بنراجع الملف قبل الطباعة. <Link href="/guide" className="text-link">شوف إرشادات تجهيز الملف ↖</Link></p></div>
          <label
            className="upload-box"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (busy) return;
              if (e.dataTransfer.files.length !== 1) {
                setFailedFile(undefined);
                setInvalidDrop(true);
                setError(
                  "اختار ملف واحد للبند. للوجهين اجمع الصفحتين في PDF واحد.",
                );
              } else void upload(e.dataTransfer.files[0]);
            }}
          >
            {fileName
              ? "استبدال التصميم"
              : "ارفع تصميمك عشان تضيف المنتج للسلة"}
            {size && (
              <small>
                مقاس القص{" "}
                <bdi dir="ltr">
                  {size.width} × {size.height}
                </bdi>{" "}
                مم · سيب ٣ مم زيادة من كل ناحية.{" "}
                {line.sides === 2 && "اجمع الوجهين في ملف واحد."}
              </small>
            )}
            <input
              className="picker-input"
              type="file"
              accept=".pdf,.ai,.psd,.png,.jpg,.jpeg"
              disabled={busy}
              onChange={(event) => {
                upload(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
            <span className="picker-action">
              {fileName ? "اختار ملف بديل" : "اختار ملف"}
            </span>
            {busy && (
              <progress aria-label="تقدم رفع التصميم" max={100} value={percent}>
                {percent}%
              </progress>
            )}
            <small>
              {fileName ? (
                <>
                  تم الرفع · <bdi>{fileName}</bdi> · في انتظار المراجعة
                </>
              ) : (
                "PDF / AI / PSD / PNG / JPG — بحد أقصى ٢٠ ميجا"
              )}
            </small>
          </label>
          {fileName && file && /\.pdf$/i.test(file.name) && (
            <ArtworkCheck
              key={uploadId}
              file={file}
              size={size}
              sides={line.sides}
            />
          )}
          {fileName && !failedFile && !invalidDrop && (
            <button
              disabled={busy}
              className="text-link"
              onClick={() => {
                setFile(undefined);
                setFileName("");
                setUploadId(undefined);
              }}
            >
              إزالة الملف
            </button>
          )}
          {(failedFile || invalidDrop) && (
            <div className="stack notice">
              <p role="alert">
                {failedFile && (
                  <>
                    <bdi>{failedFile.name}</bdi> ·{" "}
                  </>
                )}
                {error}
              </p>
              {fileName && (
                <button
                  className="button"
                  onClick={() => {
                    setFailedFile(undefined);
                    setInvalidDrop(false);
                    setError("");
                  }}
                >
                  استخدم الملف السابق <bdi>{fileName}</bdi>
                </button>
              )}
              {failedFile && (
                <button
                  className="button secondary"
                  onClick={() => upload(failedFile)}
                >
                  إعادة محاولة الرفع
                </button>
              )}
            </div>
          )}
          <label className="field">
            ملاحظات على التصميم (اختياري)
            <textarea
              maxLength={500}
              rows={2}
              disabled={busy}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          {error && !failedFile && !invalidDrop && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <button
            className="button"
            disabled={
              busy ||
              !!failedFile ||
              invalidDrop ||
              added ||
              !quote ||
              !uploadId ||
              !catalog.shipping.length
            }
            onClick={async () => {
              setBusy(true);
              try {
                await updateCart(current => {
                  if (current.length >= 20) throw new RangeError();
                  return [...current, {
                    ...line, uploadId, artworkNote: note, key: crypto.randomUUID(),
                    name: product.name, fileName, options: quote!.options, price: quote!.price,
                  }];
                });
              } catch (error) {
                if (error instanceof RangeError) return setError("السلة فيها ٢٠ بند. راجع السلة الأول.");
                setError("تعذّر حفظ السلة. اسمح بالتخزين في المتصفح أو وفّر مساحة، وجرّب إضافة المنتج تاني.");
                return;
              } finally {
                setBusy(false);
              }
              setError("");
              setAdded(true);
              debugEvent("add_to_cart");
              setFile(undefined);
              setNote("");
              setUploadId(undefined);
              setFileName("");
            }}
          >
            أضف للسلة{" "}
            {quote && <span aria-hidden="true"> · {egp(quote.price)}{isPrelaunch() ? " (تقديري)" : ""}</span>}{" "}
            <ShoppingBag size={19} />
          </button>
          {!catalog.shipping.length && (
            <p className="notice">الشحن متوقف مؤقتًا. تقدر تطلب عرض سعر.</p>
          )}
          {added && (
            <p role="status" className="notice">
              اتضاف للسلة.{" "}
              <Link className="text-link" href="/cart">
                كمّل الطلب ↖
              </Link>
            </p>
          )}
        </div>
      </div>
    </StoreFrame>
  );
}
