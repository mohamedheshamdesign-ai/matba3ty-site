"use client";
import { isPrelaunch } from "@/lib/prelaunch";
import { StagingMessage } from "./staging-message";
import { debugEvent } from "@/lib/staging";
import Link from "next/link";
import Image from "next/image";
import type { HomeContent } from "@/lib/home-content";
import {
  firstLine, Options, CustomerChoices, resolvedChoices, saleModeOf,
  selectionDelta, choiceLabels, defaultSelections, normalizeSelections,
  type ChoiceLine, type SelectedChoice,
} from "./options";
import { ArtworkCheck } from "./artwork-check";
import { ProductDetailsSection } from "./product-details";
import { useEffect, useId, useRef, useState } from "react";
import {
  description,
  type Listing,
  catalogFilter, isQuotePath, minimumQuantity, searchQuantity,
  printIndex, saleModeLabel, matchesSaleMode, startingPriceInfo,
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
  FileCheck,
} from "lucide-react";
import type { PublicCatalog } from "@/lib/pricing";
import { lineSchema } from "@/lib/schema";
import { uploadFile, egp } from "@/lib/client";
import { quoteLink } from "@/lib/quote-handoff";
import { categoryPath, sectors } from "@/lib/categories";
import { whatsappProductUrl } from "@/lib/whatsapp-order";
import { recordWhatsAppClick } from "@/lib/record-whatsapp";
import { storedAttributionRef, withAttributionRef } from "@/lib/attribution";
import { imagePath, productGallery } from "@/lib/product-image";
import { turnaroundFor, turnaroundLabel } from "@/lib/turnaround";

export type CartItem = ChoiceLine & {
  key: string;
  name: string;
  options: string;
  fileName: string;
  confirmedIn?: string;
  price: string;
  // "quote" lines have no confirmed price and must never check out at zero;
  // they are routed to a quote request / WhatsApp instead.
  priceState?: "quote" | "confirmed";
};
export function cartSnapshot(): CartItem[] | null {
  try {
    const items = JSON.parse(localStorage.getItem("mt_cart") ?? "[]");
    if (!Array.isArray(items) || items.length > 20 || !items.every(i =>
      lineSchema.safeParse(i).success && typeof i.key === "string" && i.key &&
      typeof i.name === "string" && typeof i.options === "string" &&
      typeof i.fileName === "string" && typeof i.price === "string" &&
      (i.confirmedIn === undefined || typeof i.confirmedIn === "string") &&
      (i.priceState === undefined || i.priceState === "quote" || i.priceState === "confirmed") &&
      (i.selectedChoices === undefined || (Array.isArray(i.selectedChoices) &&
        i.selectedChoices.every((c: unknown) => !!c && typeof c === "object" &&
          typeof (c as SelectedChoice).groupId === "string" &&
          typeof (c as SelectedChoice).valueId === "string")))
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

// A quote-mode product never shows an instant price, even when direct
// checkout is open for the rest of the catalog.
const instantOf = (item: { instant: boolean }) =>
  item.instant && saleModeOf(item) !== "quote";
// Detailed-price products never carry a quote-request CTA; quote-request is
// only for special/custom work.
// UX-04: two customer mode labels only, everywhere.
const ctaLabel = (item: { instant?: boolean; saleMode?: string }) => saleModeLabel(item);

function productPath(item: SearchItems[number], query: string) {
  const quantity = instantOf(item) && searchQuantity(query, item);
  return `/products/${item.slug}${quantity ? `?qty=${quantity}` : ""}`;
}

/** Lowest priced combination (or pack) for a detailed-price product.
 * Null until the owner enters and approves prices: cards then keep the
 * honest "لسه بيتظبط" state instead of an invented starting price. */
export function startingPrice(item: SearchItems[number]): number | null {
  return startingPriceInfo(item)?.price ?? null;
}

/** Card price basis, shortest honest form (owner 2026-12-19: cards had
 * far too much text): "100 قطعة" instead of the full smallest-selection
 * sentence; unit/pack bases stay as they are. */
function shortBasis(basis?: string): string {
  if (!basis) return "";
  const quantity = basis.match(/(\d+) قطعة/);
  if (quantity) return `${quantity[1]} قطعة`;
  return basis.replace(/^لأصغر اختيار: /, "");
}

function ProductCard({
  product, catalog, query = "", eager = false,
}: {
  product: SearchItems[number];
  catalog: PublicCatalog;
  minimum?: number;
  query?: string;
  eager?: boolean;
}) {
  const fromInfo = startingPriceInfo(product);
  const from = fromInfo?.price ?? null;
  const priceId = useId();
  const searched = instantOf(product) ? searchQuantity(query, product) : undefined;
  return (
    <article className="product-card" data-sale-mode={saleModeOf(product)}>
      <div className="product-picture">
        <Artwork eager={eager} kind={product.artwork} color={product.color}
          image={product.image} alt={coverAlt(product)} />
        <span className={instantOf(product) ? "product-badge instant" : "product-badge manual"}>
          {saleModeLabel(product)}
        </span>
      </div>
      <div className="product-card-body">
        <h3>
          <Link className="product-card-link" href={productPath(product, query)}
            aria-describedby={priceId}>
            {product.name}
          </Link>
        </h3>
        <p className="starting-price" id={priceId} aria-live="polite">
          {from !== null
            ? <><span className="from-label">ابتداءً من</span> <bdi className="from-price">{egp(from)}</bdi><span className="from-basis">{searched ? <><bdi>{searched}</bdi> قطعة</> : shortBasis(fromInfo?.basis)}{fromInfo?.perPiece ? <> · <bdi>{egp(fromInfo.perPiece)}</bdi> للقطعة</> : null}</span>{!catalog.settings.pricesVerified && <small className="preliminary-note">سعر مبدئي يُأكد على واتساب</small>}</>
            : saleModeOf(product) === "detailed" ? "السعر لسه بيتظبط" : "السعر يُأكد على واتساب"}
        </p>
        <span className="product-card-cta" aria-hidden="true">
          {saleModeOf(product) === "detailed" ? "شوف الاختيارات والسعر" : "اطلب عرض سعر"}
          <ChevronLeft size={17} />
        </span>
      </div>
    </article>
  );
}

/** Sticky mobile order bar: live total + the one next step + WhatsApp,
 * always reachable while choosing options on a phone. */
function StickyOrderBar({ priceText, href, hrefLabel, whatsapp, external = false, onOrderClick }: {
  priceText: string;
  href: string;
  hrefLabel: string;
  whatsapp?: string;
  external?: boolean;
  onOrderClick?: () => void;
}) {
  return (
    <div className="sticky-order-bar" role="region" aria-label="ملخص الطلب">
      <strong aria-live="polite">{priceText}</strong>
      {external ? (
        <a className="button" href={href} target="_blank" rel="noreferrer" onClick={onOrderClick}>{hrefLabel}</a>
      ) : (
        <Link className="button" href={href}>{hrefLabel}</Link>
      )}
      {whatsapp && whatsapp !== href && (
        <a className="button secondary" href={whatsapp} target="_blank" rel="noreferrer" onClick={onOrderClick}>
          واتساب
        </a>
      )}
    </div>
  );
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
      <button type="submit" aria-label="بحث">
        <Search size={21} aria-hidden="true" />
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
                className="flex min-h-11 items-center justify-between gap-2 px-3 py-2 hover:bg-white/10 focus-visible:bg-white/10"
                onMouseDown={(event) => event.preventDefault()}
              >
                <bdi className="[overflow-wrap:anywhere]">{item.name}</bdi>
                <small className="shrink-0">
                  {ctaLabel(item)}
                  {instantOf(item) && searchQuantity(draft,item) && <> · <bdi>{searchQuantity(draft,item)}</bdi> قطعة</>}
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
        <div className="announcement">{catalog.settings.home?.announcementLink && (catalog.requestsOpen || !isQuotePath(catalog.settings.home.announcementLink)) ? <Link href={catalog.settings.home.announcementLink}>{catalog.settings.banner}</Link> : !catalog.requestsOpen && catalog.settings.home?.announcementLink && isQuotePath(catalog.settings.home.announcementLink) ? "اطلب على واتساب وهنأكد السعر والتنفيذ معاك." : catalog.settings.banner}</div>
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
              src="/shop/logo-dark.svg"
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
            <Link href="/contact">تواصل معانا</Link>
          </nav>
          <div className="row">
            {catalog.checkoutOpen && (
              <Link className="bag" href="/cart" aria-label={count > 0 ? `سلة المشتريات، ${count} بند` : "سلة المشتريات"}>
                <ShoppingBag size={21} />
                <span>السلة</span>
                {count > 0 && <b>{count}</b>}
              </Link>
            )}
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
        <nav className="category-strip" aria-label="تصنيفات المطبوعات">
          <div className="container category-strip-row">
            <Link href="/#products">كل المطبوعات</Link>
            {catalog.categories.map((category) => (
              <Link key={category.id} href={categoryPath(category.id)}>{category.name}</Link>
            ))}
          </div>
        </nav>
      </header>
    </>
  );
}
export function Footer({ catalog, locale = "ar" }: { catalog: PublicCatalog; locale?: "ar" | "en" }) {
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
            <a href={`https://wa.me/${catalog.settings.whatsapp}`} target="_blank" rel="noreferrer" onClick={() => recordWhatsAppClick({ origin: "contact" })}>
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
        </div>
      </div>
      {catalog.settings.whatsapp && (
        <a
          className="floating-whatsapp"
          href={`https://wa.me/${catalog.settings.whatsapp}?text=${encodeURIComponent(withAttributionRef(locale === "en" ? "Hello Matba3ty, I have a question about printing." : "أهلًا مطبعتي، عندي استفسار عن الطباعة.", typeof window !== "undefined" ? storedAttributionRef() : undefined))}`}
          target="_blank"
          rel="noreferrer"
          aria-label={locale === "en" ? "Contact us on WhatsApp" : "تواصل معنا عبر واتساب"}
          title={locale === "en" ? "Contact us on WhatsApp" : "تواصل معنا عبر واتساب"}
          onClick={() => recordWhatsAppClick({ origin: "floating" })}
        >
          <svg viewBox="0 0 24 24" width="30" height="30" fill="currentColor" aria-hidden="true" focusable="false">
            <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
          </svg>
        </a>
      )}
      <div className="container copyright">
        © {new Date().getFullYear()}{" "}مطبعتي.{" "}كل الحقوق محفوظة.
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
        src={imagePath(image)}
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
        <article key={sample.id} className="sample-card">
          <Artwork
            thumbnail
            eager={index === 0}
            kind={sample.artwork}
            image={sample.image}
            alt={coverAlt(sample)}
          />
          <span>
            <strong>
              <Link className="product-card-link" href={`/products/${sample.slug}`}>
                {sample.name}
              </Link>
            </strong>
            <small>
              {startingPriceInfo(sample)
                ? <>ابتداءً من <bdi>{egp(startingPriceInfo(sample)!.price)}</bdi> · {shortBasis(startingPriceInfo(sample)!.basis)}{!catalog.settings.pricesVerified && " · سعر مبدئي"}</>
                : ctaLabel(sample)}
              <ArrowUpLeft size={16} aria-hidden="true" />
            </small>
          </span>
        </article>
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
      return category&&product?<Link key={id} className="button secondary" href={categoryPath(id)}>{category.name}</Link>:null;
    })}</div></section>;
    if(section==="promo")return !catalog.requestsOpen&&isQuotePath(c.promoLink)
      ? <section key={section} className="container home-band home-promo" role="status"><div><h2>اطلب على واتساب</h2><p>اختار منتجك ومواصفاتك، وابعت طلبك برسالة جاهزة وهنأكد السعر والتنفيذ معاك.</p>{catalog.settings.whatsapp && <a className="text-link" href={`https://wa.me/${catalog.settings.whatsapp}`} target="_blank" rel="noreferrer" onClick={() => recordWhatsAppClick({ origin: "home" })}>كلمنا واتساب</a>}</div></section>
      : <Link key={section} className="container home-band home-promo" href={safe(c.promoLink)}>{c.promoImage&&<Artwork image={c.promoImage}/>}<div><h2>{c.promoTitle} ↖</h2><p>{c.promoText}</p></div></Link>;
    if(section==="steps")return <section key={section} className="container home-band"><h2>{c.stepsTitle}</h2><ol className="steps">{c.steps.map((step,i)=><li key={i}><b>{String(i+1).padStart(2,"0")}</b><p>{step}</p></li>)}</ol></section>;
    return <section key={section} className="container home-band"><h2>{c.faqTitle}</h2>{c.faq.map((item,i)=><details key={i}><summary>{item.question}</summary><p>{item.answer}</p></details>)}</section>;
  })}</div>;
}

/** Honest trust strip + how-it-works under the hero: only what the model
 * actually does today (simple choices, visible price, WhatsApp
 * confirmation before execution). No turnaround/delivery/guarantee claims. */
export function TrustSteps({ steps = true }: { steps?: boolean }) {
  return (
    <section className="container trust-steps" aria-label="إزاي الطلب بيتم">
      <ul className="trust-strip-list">
        <li>اختيارات بسيطة بلغة واضحة</li>
        <li>السعر ظاهر قبل ما تطلب</li>
        <li>تأكيد على واتساب قبل التنفيذ</li>
      </ul>
      {steps && (
        <ol className="steps trust-steps-list">
          <li><b>01</b><div><h3>اختار منتجك</h3><p>اختيارات بسيطة، والسعر بيظهر وانت بتختار.</p></div></li>
          <li><b>02</b><div><h3>اطلب على واتساب</h3><p>رسالة جاهزة فيها المنتج واختياراتك والكمية والسعر الظاهر.</p></div></li>
          <li><b>03</b><div><h3>أكّد قبل التنفيذ</h3><p>بنأكد معاك السعر النهائي والتنفيذ على واتساب قبل ما نبدأ.</p></div></li>
        </ol>
      )}
    </section>
  );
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
              {ctaLabel(item)}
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
  categoryPage = false,
}: {
  catalog: PublicCatalog;
  category?: string;
  query: string;
  categoryPage?: boolean;
}) {
  const [mode, setMode] = useState("all");
  const [sort, setSort] = useState("default");
  const [showAll, setShowAll] = useState(false);
  const all = printIndex(catalog);
  const categories = catalog.categories.filter((c) =>
    all.some((p) => p.categoryId === c.id || p.otherCategories.includes(c.id)),
  );
  const searchItems = all.filter(
    (item) =>
      (!category ||
        item.categoryId === category ||
        item.otherCategories.includes(category)) &&
      matchesSaleMode(item, mode),
  );
  if (sort === "name")
    searchItems.sort((a, b) => a.name.localeCompare(b.name, "ar"));
  const minimums = new Map<string, number>();
  for (const item of searchItems) {
    const minimum = minimumQuantity(item);
    if (instantOf(item) && minimum !== undefined) minimums.set(item.id, minimum);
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
                <p className="hero-eyebrow">مطبعة أونلاين في مصر · طلبك على واتساب</p>
                <h1>{catalog.demo ? "عايز تطبع إيه؟" : catalog.settings.headline}</h1>
                <p>
                  {catalog.demo
                    ? "اختار مطبوعاتك وحدّد الكمية عشان تحسب السعر بالجنيه. محتار في المقاس أو الخامة؟ ابعت لنا فكرتك للتسعير."
                    : catalog.settings.description}
                </p>
                {!catalog.requestsOpen && <p className="notice" role="status">اختار منتجك واطلب على واتساب، وهنأكد السعر والتنفيذ معاك هناك.</p>}
                <div className="row">
                  <Link href="#products" className="button">
                    كل المطبوعات <ChevronLeft size={21} />
                  </Link>
                  {catalog.requestsOpen && <Link href="/quote" className="button secondary">
                    <ClipboardList size={20} /> اطلب عرض سعر
                  </Link>}
                </div>
                <ul className="hero-points">
                  <li>اختيارات بسيطة من غير مصطلحات</li>
                  <li>السعر ظاهر وانت بتختار</li>
                  <li>تأكيد نهائي على واتساب قبل التنفيذ</li>
                </ul>
              </div>
              <Samples catalog={catalog} />
            </section>
          </div>
        ))}
        {!filtered && <TrustSteps steps={!catalog.settings.home} />}
        {!filtered && !catalog.settings.home?.hidden.includes("categories") && (
          <>
            {!catalog.settings.home && <section className="section container category-nav" aria-label="تصنيفات المطبوعات">
              <h2>اتصفح حسب التصنيف</h2>
              <nav className="category-cards">
                {categories.map((item) => {
                  const representative = all.find((product) => product.categoryId === item.id || product.otherCategories.includes(item.id));
                  return (
                  <Link key={item.id} href={categoryPath(item.id)} className="category-card" aria-label={item.name}>
                    {representative && <Artwork thumbnail kind={representative.artwork} color={representative.color} image={representative.image} alt="" />}
                    <span className="category-card-text">
                      <strong>{item.name}</strong>
                      <small>{all.filter((product) => product.categoryId === item.id || product.otherCategories.includes(item.id)).length} منتج</small>
                    </span>
                    <ChevronLeft size={18} aria-hidden="true" />
                  </Link>
                  );
                })}
              </nav>
            </section>}
            {(() => { const seenInSector = new Set<string>(); return sectors.map((sector) => {
              const items = sector.productIds.flatMap((id) =>
                all.filter((product) => product.id === id && !seenInSector.has(product.id)))
                .slice(0, 4);
              items.forEach((product) => seenInSector.add(product.id));
              if (!items.length) return null;
              return (
                <section key={sector.id} className="section container sector-section"
                  aria-label={sector.name}>
                  <div className="row between section-heading">
                    <div>
                      <h2>{sector.name}</h2>
                      <p>{sector.description}</p>
                    </div>
                  </div>
                  <div className="product-grid">
                    {items.map((product) => (
                      <ProductCard key={product.id} product={product} catalog={catalog} />
                    ))}
                  </div>
                </section>
              );
            }); })()}
          </>
        )}
        {!filtered && (
          <section className="container design-help" aria-label="مساعدة في التصميم">
            <div>
              <p className="hero-eyebrow">التصميم مش هيعطّلك</p>
              <h2>عندك تصميم؟ ولا محتاج حد يظبطهولك؟</h2>
              <p>ابعت ملفك الجاهز وهنراجعه قبل الطباعة، أو كلمنا لو محتاج ترتيب بسيط أو تصميم من الصفر. التأكيد النهائي دايمًا على واتساب قبل التنفيذ.</p>
            </div>
            <div className="design-help-actions">
              <Link className="button" href="/guide">إرشادات تجهيز الملف</Link>
              {catalog.settings.whatsapp && (
                <a className="button secondary" href={`https://wa.me/${catalog.settings.whatsapp}?text=${encodeURIComponent(withAttributionRef("أهلًا مطبعتي، محتاج مساعدة في تصميم مطبوعات.", typeof window !== "undefined" ? storedAttributionRef() : undefined))}`} target="_blank" rel="noreferrer" onClick={() => recordWhatsAppClick({ origin: "home" })}>كلمنا واتساب</a>
              )}
            </div>
          </section>
        )}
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
              {categoryPage && category && (
                <nav className="breadcrumb" aria-label="مسار التنقل">
                  <Link href="/">الرئيسية</Link> /{" "}
                  <Link href="/#products">المطبوعات</Link> /{" "}
                  {categories.find((c) => c.id === category)?.name}
                </nav>
              )}
              {category && categories.find((c) => c.id === category)?.description && (
                <p>{categories.find((c) => c.id === category)?.description}</p>
              )}
              <p role="status">
                {products.length} نتيجة · اختار منتج عشان تشوف التفاصيل
              </p>
            </div>
            <div className="filters">
              <select
                aria-label="طريقة عرض السعر"
                value={mode}
                onChange={(e) => setMode(e.target.value)}
              >
                <option value="all">كل المنتجات</option>
                <option value="detailed">سعر جاهز حسب اختيارك</option>
                <option value="quote">سعر بعد مراجعة التفاصيل</option>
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
                href={categoryPath(item.id)}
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
            {(filtered || showAll ? products : products.slice(0, 12)).map((product, index) => (
              <ProductCard key={product.id} product={product} catalog={catalog}
                minimum={minimums.get(product.id)} query={query}
                eager={filtered && index === 0} />
            ))}
          </div>
          {!filtered && !showAll && products.length > 12 && (
            <p className="show-all-products">
              <button type="button" className="button secondary" onClick={() => setShowAll(true)}>
                اعرض كل المطبوعات ({products.length})
              </button>
            </p>
          )}
        </section>
        {catalog.requestsOpen && filtered && <section className="container why-section">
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
  locale = "ar",
}: {
  catalog: PublicCatalog;
  children: React.ReactNode;
  locale?: "ar" | "en";
}) {
  return (
    <>
      <Header catalog={catalog} />
      <main id="main" className="container section">
        {children}
      </main>
      <Footer catalog={catalog} locale={locale} />
    </>
  );
}
/** Related products from the same category so the product page is not a
 * dead end. */
export function RelatedProducts({ catalog, product }: {
  catalog: PublicCatalog;
  product: { id: string; categoryId: string };
}) {
  const related = printIndex(catalog)
    .filter((item) => item.id !== product.id && item.categoryId === product.categoryId)
    .slice(0, 4);
  if (!related.length) return null;
  return (
    <section className="section related-products" aria-label="منتجات ذات صلة">
      <h2>ممكن يعجبك كمان</h2>
      <div className="product-grid">
        {related.map((item) => (
          <ProductCard key={item.id} product={item} catalog={catalog} />
        ))}
      </div>
    </section>
  );
}

export function ProductPhotos({product}:{product:Listing}) {
  const images=productGallery(product);
  const [active,setActive]=useState(0);
  const [zoomed,setZoomed]=useState(false);
  const touchX=useRef<number|null>(null);
  const current=images[Math.min(active,images.length-1)];
  const move=(step:number)=>{
    setZoomed(false);
    setActive((value)=>(value+step+images.length)%images.length);
  };
  if(!current) return <Artwork kind={product.artwork} color={product.color} alt={product.name}/>;
  return <>
    <div className={`gallery-main${zoomed?" gallery-zoomed":""}`}
      role="group" aria-label={`صور ${product.name}`}
      tabIndex={images.length>1?0:undefined}
      onKeyDown={(event)=>{
        if(event.key==="ArrowLeft")move(1);
        if(event.key==="ArrowRight")move(-1);
      }}
      onTouchStart={(event)=>{touchX.current=event.touches[0].clientX;}}
      onTouchEnd={(event)=>{
        if(touchX.current===null||images.length<2)return;
        const dx=event.changedTouches[0].clientX-touchX.current;
        touchX.current=null;
        if(Math.abs(dx)>40)move(dx<0?1:-1);
      }}>
      <Artwork eager alt={current.alt} kind={product.artwork} color={product.color} image={current.id}/>
      {images.length>1 && <>
        <button type="button" className="gallery-arrow gallery-prev" aria-label="الصورة اللي قبلها" onClick={()=>move(-1)}>›</button>
        <button type="button" className="gallery-arrow gallery-next" aria-label="الصورة اللي بعدها" onClick={()=>move(1)}>‹</button>
        <span className="gallery-counter" aria-live="polite">{active+1} / {images.length} · {current.label}</span>
      </>}
    </div>
    <p className="muted gallery-disclosure">الصور للتوضيح، والمنتج النهائي حسب اختياراتك وتصميمك.</p>
    <div className="row gallery-tools">
      <button type="button" className="text-link" aria-pressed={zoomed}
        onClick={()=>setZoomed((value)=>!value)}>
        {zoomed?"تصغير الصورة":"تكبير الصورة"}
      </button>
      <a className="text-link inspect-sample" href={imagePath(current.id)} target="_blank" rel="noopener">عرض الصورة بحجم أكبر ↖</a>
    </div>
    {images.length>1 && <div className="gallery">{images.map((image,index)=>
      <button type="button" key={image.id} aria-pressed={index===active}
        aria-label={image.label}
        onClick={()=>{setActive(index);setZoomed(false);}}>
        <Artwork thumbnail image={image.id} kind={product.artwork}/>
        <small>{image.label}</small>
      </button>)}</div>}
  </>;
}

type PublicQuote = {
  price: string | null;
  unitPrice: string | null;
  options: string;
  quantity?: number;
  priceState?: "quote" | "confirmed";
};

// Quote handoff carries choice=group:value pairs. quoteLink owns that
// format; append any missing pairs so selections are never dropped.
function quoteHrefFor(line: ChoiceLine): string {
  const href = quoteLink(line);
  const picks = line.selectedChoices ?? [];
  if (!picks.length || href.includes("choice=")) return href;
  const extra = picks
    .map((pick) => `choice=${encodeURIComponent(`${pick.groupId}:${pick.valueId}`)}`)
    .join("&");
  return `${href}${href.includes("?") ? "&" : "?"}${extra}`;
}

function whatsappHref(catalog: PublicCatalog, text: string): string | undefined {
  return catalog.settings.whatsapp
    ? `https://wa.me/${catalog.settings.whatsapp}?text=${encodeURIComponent(text)}`
    : undefined;
}


/** Vistaprint-style quantity price table: same current selections, every
 * quantity in the price matrix, total + per-piece. Rows are buttons that
 * switch the quantity choice. Preliminary labelling stays with the price. */
function QuantityPriceTable({ product, groups, line, change, preliminary }: {
  product: PublicCatalog["products"][number];
  groups: ReturnType<typeof resolvedChoices>;
  line: ChoiceLine;
  change: (next: ChoiceLine) => void;
  preliminary: boolean;
}) {
  const matrixIds = new Set(product.priceMatrixGroupIds ?? []);
  const quantityGroup = groups.find((group) => matrixIds.has(group.groupId) && group.values.some((value) => value.quantity));
  if (!quantityGroup || !(product.combinationPrices ?? []).length) return null;
  const picks = normalizeSelections(groups, line.selectedChoices);
  const outsideDelta = selectionDelta(groups.filter((group) => !matrixIds.has(group.groupId)), picks);
  if (outsideDelta === null) return null;
  const rows = quantityGroup.values.flatMap((value) => {
    if (!value.quantity) return [];
    const wanted = picks
      .filter((pick) => matrixIds.has(pick.groupId))
      .map((pick) => pick.groupId === quantityGroup.groupId ? { ...pick, valueId: value.id } : pick)
      .map((pick) => `${pick.groupId}:${pick.valueId}`).sort().join("|");
    const entry = (product.combinationPrices ?? []).find((item) =>
      (item.selections ?? []).map((sel) => `${sel.groupId}:${sel.valueId}`).sort().join("|") === wanted);
    const price = entry && Number(entry.price) > 0 ? Number(entry.price) + outsideDelta : null;
    return price === null ? [] : [{ value, quantity: value.quantity, price }];
  });
  if (rows.length < 2) return null;
  const current = picks.find((pick) => pick.groupId === quantityGroup.groupId)?.valueId;
  const baseUnit = rows[0].price / rows[0].quantity;
  return (
    <section className="quantity-table" aria-label="أسعار الكميات">
      <div className="quantity-table-head">
        <h2>سعر الكمية</h2>
        {preliminary && <small>أسعار مبدئية تُأكد على واتساب</small>}
      </div>
      <div className="quantity-rows" role="group" aria-label="اختيار الكمية من جدول الأسعار">
        {rows.map((row) => {
          const unit = row.price / row.quantity;
          const saving = baseUnit > 0 ? Math.round((1 - unit / baseUnit) * 100) : 0;
          return (
            <button key={row.value.id} type="button" className={row.value.id === current ? "quantity-row selected" : "quantity-row"}
              aria-pressed={row.value.id === current}
              onClick={() => change({ ...line, quantity: row.quantity, selectedChoices: picks.map((pick) => pick.groupId === quantityGroup.groupId ? { ...pick, valueId: row.value.id } : pick) })}>
              <span className="quantity-count"><bdi>{row.quantity}</bdi> قطعة</span>
              <span className="quantity-unit"><bdi>{egp(unit)}</bdi> للقطعة{saving > 0 && <em>وفّر <bdi>{saving}%</bdi></em>}</span>
              <bdi className="quantity-total">{egp(row.price)}</bdi>
            </button>
          );
        })}
      </div>
      <p className="muted">كل ما الكمية تكبر، سعر القطعة بيقل. السعر النهائي بيتأكد على واتساب قبل التنفيذ.</p>
    </section>
  );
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
  const groups = resolvedChoices(product);
  const hasChoices = groups.length > 0;
  const quoteMode = saleModeOf(product) === "quote";
  const [line, setLine] = useState<ChoiceLine>(() => {
    const initial = firstLine(product);
    return quantity ? { ...initial, quantity } : initial;
  });
  const [quote, setQuote] = useState<PublicQuote | null>(null);
  const [updating, setUpdating] = useState(!quoteMode);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [fileName, setFileName] = useState("");
  const [uploadId, setUploadId] = useState<string>();
  const [file, setFile] = useState<File>();
  const [failedFile, setFailedFile] = useState<File>();
  const [invalidDrop, setInvalidDrop] = useState(false);
  const [priceError, setPriceError] = useState("");
  const [qtyNotice, setQtyNotice] = useState("");
  const [note, setNote] = useState("");
  const [designMethod, setDesignMethod] = useState("عندي تصميم جاهز");
  const size = catalog.sizes.find((s) => s.id === line.sizeId);
  const paper = catalog.papers.find((p) => p.id === line.paperId);
  const [percent, setPercent] = useState(0);
  const [added, setAdded] = useState(false);

  // The product page is ISR-cached, so a ?qty= deep link is applied here
  // after mount instead of forcing the whole page dynamic per request.
  useEffect(() => {
    if (quantity !== undefined || product.listed) return;
    const raw = new URLSearchParams(window.location.search).get("qty");
    if (!raw) return;
    const wanted = /^\d+$/.test(raw) ? Number(raw) : NaN;
    const timer = window.setTimeout(() => {
      if (product.quantities.includes(wanted)) {
        setLine((current) =>
          current.quantity === wanted ? current : { ...current, quantity: wanted },
        );
      } else {
        setQtyNotice("الكمية المطلوبة مش متاحة. راجع الكمية قبل رفع التصميم.");
      }
    }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const delta = selectionDelta(groups, line.selectedChoices);
  const unpriced = delta === null;
  const pack = product.packs?.find((item) => item.id === line.packId);
  const packPrice =
    pack && "price" in pack && pack.price !== null && pack.price !== undefined && pack.price !== ""
      ? Number(pack.price)
      : null;
  // Instant local total for listed packs: pack price + priced choice deltas,
  // shown the moment a choice changes while the server confirms behind it.
  const localPrice =
    !quoteMode && product.listed && packPrice !== null && Number.isFinite(packPrice) && delta !== null
      ? packPrice * Math.max(1, line.quantity) + delta
      : null;
  const serverPrice =
    quote && quote.price !== null && quote.priceState !== "quote" ? Number(quote.price) : null;
  const priceOnWhatsApp =
    quoteMode || unpriced || quote?.priceState === "quote" || (quote !== null && quote.price === null);
  const displayPrice = priceOnWhatsApp ? null : localPrice ?? serverPrice;
  const optionsText = quote?.options || choiceLabels(groups, line.selectedChoices).join(" · ");
  const orderOptions = [optionsText, `التصميم: ${designMethod}`].filter(Boolean).join(" · ");

  function change(next: ChoiceLine) {
    // Optimistic calculator update: adjust the last server total by the
    // priced delta difference immediately, then let the server confirm.
    const before = selectionDelta(groups, line.selectedChoices);
    const after = selectionDelta(groups, next.selectedChoices);
    if (
      !quoteMode && before !== null && after !== null && after !== before &&
      quote && quote.price !== null && quote.priceState !== "quote"
    ) {
      const adjusted = Number(quote.price) + (after - before);
      setQuote({
        ...quote,
        price: String(adjusted),
        unitPrice: next.quantity ? String(adjusted / next.quantity) : quote.unitPrice,
        options: hasChoices ? choiceLabels(groups, next.selectedChoices).join(" · ") : quote.options,
      });
    }
    setLine(next);
    setAdded(false);
    setPriceError("");
    if (!quoteMode) setUpdating(true);
  }
  function calculate() {
    setPriceError("");
    setUpdating(true);
    setRefresh((previous) => previous + 1);
  }
  useEffect(() => {
    if (quoteMode) return;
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
        if (!controller.signal.aborted) {
          setQuote(result);
          setUpdating(false);
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setQuote(null);
          setUpdating(false);
          setPriceError(
            error instanceof TypeError
              ? "تعذّر الاتصال. جرّب تاني."
              : (error as Error).message,
          );
        }
      }
    }, 150);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [line, refresh, quoteMode]);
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
  const escapeWhatsApp = whatsappHref(
    catalog,
    withAttributionRef(
      `أهلًا مطبعتي، عايز ${product.name} بمواصفات مختلفة عن الاختيارات المعروضة.`,
      typeof window !== "undefined" ? storedAttributionRef() : undefined,
    ),
  );
  // UX-01: the primary CTA on a detailed-price product is a ready
  // WhatsApp order carrying product, choices, quantity and shown price.
  const orderWhatsApp = catalog.settings.whatsapp && !quoteMode
    ? whatsappProductUrl(catalog.settings.whatsapp, {
        productName: product.name,
        options: orderOptions,
        quantity: line.quantity,
        price: displayPrice,
        preliminary: !catalog.settings.pricesVerified,
        sourceRef: typeof window !== "undefined" ? storedAttributionRef() : undefined,
      })
    : undefined;
  const canAdd =
    !quoteMode && !priceOnWhatsApp && serverPrice !== null && !updating &&
    !!uploadId && catalog.shipping.length > 0;
  return (
    <StoreFrame catalog={catalog}>
      <StickyOrderBar
        priceText={priceOnWhatsApp
          ? quoteMode ? "السعر يُأكد على واتساب" : "السعر لسه بيتظبط"
          : displayPrice !== null ? `${egp(displayPrice)} · ${line.quantity} قطعة` : "جاري الحساب…"}
        href={orderWhatsApp ?? (quoteMode ? quoteHrefFor(line) : "#order-form")}
        hrefLabel={orderWhatsApp ? "اطلب على واتساب" : quoteMode ? "طلب عرض سعر" : "كمّل الطلب"}
        external={!!orderWhatsApp}
        onOrderClick={() => recordWhatsAppClick({ origin: "product", productId: product.id, productName: product.name, choices: optionsText, quantity: line.quantity, shownPrice: displayPrice, preliminaryPrice: !catalog.settings.pricesVerified, notes: note })}
      />
      <div className="breadcrumb">
        <Link href="/">الرئيسية</Link> /{" "}
        <Link href="/#products">المطبوعات</Link>
        {catalog.categories.find((c) => c.id === product.categoryId) && (
          <> / <Link href={categoryPath(product.categoryId)}>
            {catalog.categories.find((c) => c.id === product.categoryId)?.name}
          </Link></>
        )}{" "}/ {product.name}
        {product.englishName && product.englishDescription && <> · <Link lang="en" dir="ltr" href={`/en/products/${product.slug}`}>English</Link></>}
      </div>
      {qtyNotice && <p className="notice" role="status">{qtyNotice}</p>}
      <div className="grid two product-detail print-config">
        <div className="product-sample">
          <ProductPhotos product={product}/>
        </div>
        <div className="stack config-fields" id="order-form">
          <div className="config-heading">
            <div className="eyebrow">
              {saleModeLabel(product)}
            </div>
            <h1 className="page-title">{product.name}</h1>
            <p className="muted">{description(product, catalog)}</p>
          </div>
          <div className="quote-box job-price">
            <div aria-live="polite" aria-atomic="true">
              {priceOnWhatsApp ? (
                <>
                  <div className="price-row">
                    <strong>{quoteMode ? "طلب عرض سعر" : "سعر التركيبة لسه بيتظبط"}</strong>
                    <bdi className="price">{quoteMode ? "يُأكد على واتساب" : "قريبًا"}</bdi>
                  </div>
                  {optionsText && <p>{optionsText}</p>}
                  <p className="muted">
                    {quoteMode
                      ? "اختار اللي يناسبك وابعت طلب عرض سعر، وهنأكد السعر والتنفيذ معاك على واتساب."
                      : "سعر التركيبة دي لسه ما اتعتمدش. اختار تركيبة تانية أو كلمنا واتساب وهنساعدك."}
                  </p>
                </>
              ) : displayPrice !== null ? (
                <>
                  <div className="price-row">
                    <strong>{isPrelaunch() ? `التقدير · ${line.quantity} قطعة` : product.listed ? "إجمالي الباقة" : `إجمالي ${line.quantity} قطعة`}</strong>
                    <bdi className="price">{egp(displayPrice)}</bdi>
                  </div>
                  {updating && <p className="muted" role="status">جاري تحديث السعر…</p>}
                  {!catalog.settings.pricesVerified && <p className="muted">سعر مبدئي يُأكد على واتساب قبل التنفيذ.</p>}
                  {optionsText && <p>{optionsText}</p>}
                  <p className="muted">
                    {!product.listed && quote?.unitPrice && <><bdi>{egp(quote.unitPrice)}</bdi> للقطعة · </>}
                    {"الشحن يُتفق عليه على واتساب"}
                  </p>
                </>
              ) : (
                <p>{priceError || "جاري حساب السعر…"}</p>
              )}
            </div>
            {priceError && !priceOnWhatsApp && <button className="button secondary" onClick={calculate}>إعادة حساب السعر</button>}
            {!quoteMode && catalog.settings.minimumOrder !== undefined && <small>الحد الأدنى لإجمالي المطبوعات في السلة <bdi>{egp(catalog.settings.minimumOrder)}</bdi></small>}
          </div>
          {!quoteMode && (
            <details>
              <summary>الشحن حسب المحافظة</summary>
              {catalog.shipping.map((s) => <p key={s.id}>{s.name} · {egp(s.fee)}</p>)}
              <p>الشحن وموعد التسليم يُتفق عليهما على واتساب بعد مراجعة الطلب.</p>
            </details>
          )}
          <Options product={product} line={line} change={change} />
          {!quoteMode && <QuantityPriceTable product={product} groups={groups} line={line} change={change} preliminary={!catalog.settings.pricesVerified} />}
          <fieldset className="design-method">
            <legend>التصميم جاهز؟</legend>
            <div className="design-method-options">
              {["عندي تصميم جاهز", "عندي لوجو وعايز ترتيب بسيط", "محتاج تصميم من الصفر"].map((option) => (
                <label key={option} className={designMethod === option ? "selected" : ""}>
                  <input type="radio" name="design-method" value={option} checked={designMethod === option} onChange={() => setDesignMethod(option)} />
                  <span>{option}</span>
                </label>
              ))}
            </div>
            <small className="muted">اختيارك هيروح مع رسالة الواتساب، وهنراجع الملف معاك قبل الطباعة.</small>
          </fieldset>
          {/* Assigned customer choices replace the technical selectors:
              paper/finishing/sides/quantity mapping lives in the dashboard
              and the line still carries sensible base defaults. */}
          {!product.listed && !hasChoices && (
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
                    "الخامة",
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
          {paper && !hasChoices && (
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
          {!product.listed && !hasChoices && product.finishingIds.length > 0 && (
            <fieldset className="finish-options">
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
          )}
          <div className="config-total" aria-hidden="true">
            <span>{quoteMode ? "طلب عرض سعر" : isPrelaunch() ? `التقدير الإجمالي · ${line.quantity} قطعة` : product.listed ? "سعر الباقة" : `إجمالي ${line.quantity} قطعة`}</span>
            <bdi>{priceOnWhatsApp ? (quoteMode ? "يُأكد على واتساب" : "لسه بيتظبط") : displayPrice !== null ? egp(displayPrice) : priceError ? "راجع الاختيارات" : "جاري الحساب…"}</bdi>
          </div>
          {(hasChoices || quoteMode) && (
            <p className="choice-escape">
              عايز حاجة مختلفة؟ اكتبها في ملاحظات الطلب
              {escapeWhatsApp && (
                <> أو <a className="text-link" href={escapeWhatsApp} target="_blank" rel="noreferrer" onClick={() => recordWhatsAppClick({ origin: "product", productId: product.id, productName: product.name, choices: optionsText, quantity: line.quantity, shownPrice: displayPrice, preliminaryPrice: !catalog.settings.pricesVerified, notes: note })}>كلمنا واتساب</a></>
              )}{" "}
              وهنظبطهالك.
            </p>
          )}
          {quoteMode ? (
            <>
              <Link className="button" href={quoteHrefFor(line)}>
                <ClipboardList size={19} aria-hidden="true" /> طلب عرض سعر
              </Link>
              <small className="muted">اختياراتك هتتنقل مع الطلب، والسعر هيتأكد معاك على واتساب قبل التنفيذ.</small>
            </>
          ) : (
            <>
              {orderWhatsApp && (
                <>
                  <a className="button" href={orderWhatsApp} target="_blank" rel="noreferrer"
                    onClick={() => recordWhatsAppClick({ origin: "product", productId: product.id, productName: product.name, choices: optionsText, quantity: line.quantity, shownPrice: displayPrice, preliminaryPrice: !catalog.settings.pricesVerified, notes: note })}>
                    اطلب على واتساب{displayPrice !== null && <span aria-hidden="true"> · {egp(displayPrice)} · {line.quantity} قطعة</span>}
                  </a>
                  <small className="muted">
                    هنبعت اختياراتك والكمية والسعر الظاهر في رسالة جاهزة، والتأكيد النهائي على واتساب. مفيش دفع أونلاين أو دفع عند الاستلام.
                  </small>
                  <ul className="order-benefits">
                    <li>رسالة جاهزة فيها اختياراتك والسعر الظاهر</li>
                    <li>مراجعة للملف وتأكيد نهائي قبل التنفيذ</li>
                    <li>{turnaroundLabel(turnaroundFor(product, catalog.categories.find((c) => c.id === product.categoryId)))}</li>
                    <li>مفيش دفع أونلاين ولا دفع عند الاستلام</li>
                  </ul>
                </>
              )}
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
                {size && !hasChoices && (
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
              {priceOnWhatsApp ? (
                <>
                  <button className="button secondary" disabled>
                    سعر التركيبة لسه بيتظبط
                  </button>
                  <small className="muted">
                    اختار تركيبة تانية أو كلمنا واتساب، والمنتج مش هيتضاف للسلة بسعر صفر.
                  </small>
                </>
              ) : (
                <button
                  className="button secondary"
                  disabled={busy || !!failedFile || invalidDrop || added || !canAdd}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await updateCart(current => {
                        if (current.length >= 20) throw new RangeError();
                        return [...current, {
                          ...line,
                          selectedChoices: hasChoices
                            ? normalizeSelections(groups, line.selectedChoices)
                            : line.selectedChoices,
                          uploadId, artworkNote: note, key: crypto.randomUUID(),
                          name: product.name, fileName,
                          options: quote!.options || optionsText,
                          price: quote!.price!,
                          priceState: quote!.priceState ?? "confirmed",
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
                  {displayPrice !== null && <span aria-hidden="true"> · {egp(displayPrice)}{isPrelaunch() ? " (تقديري)" : ""}</span>}{" "}
                  <ShoppingBag size={19} />
                </button>
              )}
              {!catalog.shipping.length && (
                <p className="notice">الشحن يُتفق عليه على واتساب.</p>
              )}
              {added && (
                <p role="status" className="notice">
                  اتضاف للسلة.{" "}
                  <Link className="text-link" href="/cart">
                    كمّل الطلب ↖
                  </Link>
                </p>
              )}
            </>
          )}
        </div>
      </div>
      <ProductDetailsSection product={product} />
      <RelatedProducts catalog={catalog} product={product} />
    </StoreFrame>
  );
}

// Inquiry (quote-mode) product page body: assigned customer choices plus a
// quantity, carried into /quote as product + choice params. While intake is
// paused the choices stay browsable but nothing can be submitted.
export function InquiryBuilder({
  catalog,
  product,
  note,
}: {
  catalog: PublicCatalog;
  product: Listing;
  note?: string;
}) {
  const groups = resolvedChoices(product);
  const quantities = (product as { quantities?: unknown }).quantities;
  const quantityOptions = Array.isArray(quantities)
    ? quantities.filter((value): value is number => typeof value === "number" && value > 0)
    : [];
  const packs = (product as { packs?: { id: string; name: string }[] }).packs ?? [];
  const openingInfo = startingPriceInfo(product);
  const [selected, setSelected] = useState<SelectedChoice[]>(() =>
    openingInfo?.selections?.length
      ? normalizeSelections(groups, [
          ...defaultSelections(groups).filter(
            (pick) => !openingInfo.selections!.some((sel) => sel.groupId === pick.groupId),
          ),
          ...openingInfo.selections,
        ])
      : defaultSelections(groups));
  const [quantity, setQuantity] = useState(openingInfo?.quantity ?? quantityOptions[0] ?? 1);
  const [packId, setPackId] = useState(packs[0]?.id ?? "");
  const picks = normalizeSelections(groups, selected);
  // A quantity choice already answers the quantity; a pack contains its own
  // count and the quote form asks explicitly. Only ask here otherwise.
  const choiceQuantity = picks
    .map((pick) => groups.find((g) => g.groupId === pick.groupId)?.values.find((v) => v.id === pick.valueId)?.quantity)
    .find((value) => value);
  const query = new URLSearchParams({ product: product.id, qty: String(choiceQuantity ?? quantity) });
  if (packId) query.set("pack", packId);
  for (const pick of picks) query.append("choice", `${pick.groupId}:${pick.valueId}`);
  const detailed = saleModeOf(product) === "detailed";
  const matrixIds = new Set(
    ((product as { priceMatrixGroupIds?: string[] }).priceMatrixGroupIds ?? []),
  );
  const combination = (
    (product as { combinationPrices?: { selections: SelectedChoice[]; price: string }[] })
      .combinationPrices ?? []
  ).find(
    (entry) =>
      entry.selections
        .map((sel) => `${sel.groupId}:${sel.valueId}`)
        .sort()
        .join("|") ===
      picks
        .filter((pick) => matrixIds.has(pick.groupId))
        .map((pick) => `${pick.groupId}:${pick.valueId}`)
        .sort()
        .join("|"),
  );
  const outsideDelta = selectionDelta(
    groups.filter((group) => !matrixIds.has(group.groupId)),
    picks,
  );
  const combinationPrice =
    detailed && combination?.price && Number(combination.price) > 0 && outsideDelta !== null
      ? Number(combination.price) + outsideDelta
      : null;
  const packName = packs.find((pack) => pack.id === packId)?.name;
  const orderQuantity = choiceQuantity ?? quantity;
  const sourceRef = typeof window !== "undefined" ? storedAttributionRef() : undefined;
  // UX-01: ready WhatsApp order with product, choices, quantity, price.
  const orderWhatsApp = catalog.settings.whatsapp
    ? whatsappProductUrl(catalog.settings.whatsapp, {
        productName: product.name,
        options: choiceLabels(groups, picks).join(" · "),
        quantity: packs.length ? undefined : orderQuantity,
        quantityLabel: packs.length ? packName : undefined,
        price: detailed ? combinationPrice : null,
        preliminary: !catalog.settings.pricesVerified,
        sourceRef,
      })
    : undefined;
  const escapeWhatsApp = whatsappHref(
    catalog,
    withAttributionRef(
      `أهلًا مطبعتي، عايز ${product.name} بمواصفات مختلفة عن الاختيارات المعروضة.`,
      sourceRef,
    ),
  );
  const startInfo = startingPriceInfo(product);
  return (
    <div className="stack" id="order-form">
      <StickyOrderBar
        priceText={detailed
          ? combinationPrice !== null
            ? `${egp(combinationPrice)} · ${orderQuantity} قطعة`
            : "السعر لسه بيتظبط"
          : startInfo
            ? `يبدأ من ${egp(startInfo.price)} ${startInfo.basis}`
            : "السعر يُأكد على واتساب"}
        href={detailed || !catalog.requestsOpen
          ? orderWhatsApp ?? "#order-form"
          : `/quote?${query}`}
        hrefLabel={detailed || !catalog.requestsOpen ? "اطلب على واتساب" : "طلب عرض سعر"}
        external={detailed || !catalog.requestsOpen}
        onOrderClick={() => recordWhatsAppClick({ origin: "product", productId: product.id, productName: product.name, choices: choiceLabels(groups, picks).join(" · "), quantity: orderQuantity, shownPrice: detailed ? combinationPrice : startInfo?.price ?? null, preliminaryPrice: !catalog.settings.pricesVerified })}
      />
      {note && <p className="notice" role="status">{note}</p>}
      {!detailed && startInfo && (
        <div className="quote-box job-price" aria-live="polite">
          <div className="price-row">
            <strong>يبدأ من</strong>
            <bdi className="price">
              {egp(startInfo.price)} {startInfo.basis}
            </bdi>
          </div>
          <p className="muted">
            ده سعر أصغر اختيار متاح؛ السعر النهائي حسب المقاس والخامة والكمية اللي تختارها،
            ويُأكد معاك على واتساب قبل التنفيذ.
            {!catalog.settings.pricesVerified && " السعر الظاهر مبدئي يُأكد على واتساب."}
          </p>
        </div>
      )}
      {detailed && (
        <div className="quote-box job-price" aria-live="polite">
          <div className="price-row">
            <strong>سعر جاهز حسب اختيارك · {orderQuantity} قطعة</strong>
            <bdi className="price">
              {combinationPrice !== null ? egp(combinationPrice) : "لسه بيتظبط"}
            </bdi>
          </div>
          <p className="muted">
            {combinationPrice !== null
              ? `ده سعر التركيبة اللي اخترتها لعدد ${orderQuantity} قطعة${orderQuantity > 1 ? ` (${egp(combinationPrice / orderQuantity)} للقطعة)` : ""}${choiceLabels(groups, picks).length ? ` (${choiceLabels(groups, picks).join(" · ")})` : ""}.${!catalog.settings.pricesVerified ? " سعر مبدئي يُأكد على واتساب قبل التنفيذ." : ""}`
              : "اختار الاختيارات والكمية وهيظهر سعر التركيبة هنا."}
          </p>
        </div>
      )}
      <CustomerChoices groups={groups} selected={selected} onChange={setSelected} />
      {packs.length > 0 && (
        <label className="field">
          اختار الباقة
          <select value={packId} onChange={(event) => setPackId(event.target.value)}>
            {packs.map((pack) => (
              <option key={pack.id} value={pack.id}>{pack.name}</option>
            ))}
          </select>
        </label>
      )}
      {!choiceQuantity && !packs.length && (
      <label className="field">
        الكمية
        {quantityOptions.length ? (
          <select value={quantity} onChange={(event) => setQuantity(Number(event.target.value))}>
            {quantityOptions.map((value) => (
              <option key={value} value={value}>{value} قطعة</option>
            ))}
          </select>
        ) : (
          <input
            type="number"
            inputMode="numeric"
            min="1"
            max="100000"
            value={quantity}
            onChange={(event) => setQuantity(Math.max(1, Number(event.target.value) || 1))}
          />
        )}
      </label>
      )}
      {detailed ? (
        <>
          {orderWhatsApp ? (
            <a className="button" href={orderWhatsApp} target="_blank" rel="noreferrer"
              onClick={() => recordWhatsAppClick({ origin: "product", productId: product.id, productName: product.name, choices: choiceLabels(groups, picks).join(" · "), quantity: orderQuantity, shownPrice: combinationPrice, preliminaryPrice: !catalog.settings.pricesVerified })}>
              اطلب على واتساب{combinationPrice !== null && <span aria-hidden="true"> · {egp(combinationPrice)} · {orderQuantity} قطعة</span>}
            </a>
          ) : (
            <Link className="button" href="/contact">تواصل مع المطبعة</Link>
          )}
          <small className="muted">
            هنبعت اختياراتك والكمية والسعر الظاهر في رسالة جاهزة، والتأكيد النهائي على واتساب.
            مفيش دفع أونلاين أو دفع عند الاستلام.
            {escapeWhatsApp && (
              <> عايز مواصفات مختلفة؟ <a className="text-link" href={escapeWhatsApp} target="_blank" rel="noreferrer" onClick={() => recordWhatsAppClick({ origin: "product", productId: product.id, productName: product.name, choices: choiceLabels(groups, picks).join(" · "), quantity: orderQuantity, shownPrice: detailed ? combinationPrice : startInfo?.price ?? null, preliminaryPrice: !catalog.settings.pricesVerified })}>كلمنا واتساب</a>.</>
            )}
          </small>
          <p className="trust-line">اختيارات بسيطة · السعر ظاهر قبل الطلب · التأكيد على واتساب قبل التنفيذ · {turnaroundLabel(turnaroundFor(product, catalog.categories.find((c) => c.id === product.categoryId)))}</p>
        </>
      ) : catalog.requestsOpen ? (
        <>
          <p className="choice-escape">
            عايز حاجة مختلفة؟ اكتبها في ملاحظات الطلب
            {escapeWhatsApp && (
              <> أو <a className="text-link" href={escapeWhatsApp} target="_blank" rel="noreferrer" onClick={() => recordWhatsAppClick({ origin: "product", productId: product.id, productName: product.name, choices: choiceLabels(groups, picks).join(" · "), quantity: orderQuantity, shownPrice: detailed ? combinationPrice : startInfo?.price ?? null, preliminaryPrice: !catalog.settings.pricesVerified })}>كلمنا واتساب</a></>
            )}{" "}
            وهنظبطهالك.
          </p>
          <Link href={`/quote?${query}`} className="button">
            <ClipboardList size={19} aria-hidden="true" /> طلب عرض سعر
          </Link>
          <small className="muted">اختياراتك والكمية هيتنقلوا مع الطلب، والسعر هيتأكد معاك على واتساب.</small>
          <p className="trust-line">اختيارات بسيطة · السعر يُأكد على واتساب قبل التنفيذ · {turnaroundLabel(turnaroundFor(product, catalog.categories.find((c) => c.id === product.categoryId)))}</p>
        </>
      ) : (
        <>
          {orderWhatsApp ? (
            <a className="button" href={orderWhatsApp} target="_blank" rel="noreferrer"
              onClick={() => recordWhatsAppClick({ origin: "product", productId: product.id, productName: product.name, choices: choiceLabels(groups, picks).join(" · "), quantity: orderQuantity, shownPrice: startInfo?.price ?? null, preliminaryPrice: !catalog.settings.pricesVerified })}>
              اطلب على واتساب
            </a>
          ) : (
            <Link className="button" href="/contact">تواصل مع المطبعة</Link>
          )}
          <small className="muted">
            ابعت اختياراتك والكمية في رسالة جاهزة، وهنأكد السعر والتنفيذ معاك على واتساب.
          </small>
          <Link className="text-link" href="/track">تابع طلب سابق</Link>
        </>
      )}
    </div>
  );
}
