"use client";
import Link from "next/link";
import Image from "next/image";
import { useEffect, useId, useRef, useState } from "react";
import {
  ArrowUpLeft, BadgeCheck, ChevronLeft, Clock3, Menu, MessageCircle,
  Palette, Search, ShoppingBag, Sparkles, X,
} from "lucide-react";
import type { PublicCatalog } from "@/lib/pricing";
import type { HomeContent } from "@/lib/home-content";
import {
  isQuotePath, printIndex, saleModeLabel, startingPriceInfo,
  type Listing,
} from "@/lib/discovery";
import {
  cardItem, homeSlice, listingQueryParams,
  type CardItem, type HomeSlice, type ListingMode, type ListingPage,
  type ListingQuantity, type ListingSort,
} from "@/lib/listing";
import { categoryPath, sectors } from "@/lib/categories";
import { imagePath, productGallery } from "@/lib/product-image";
import { turnaroundFor } from "@/lib/turnaround";
import { visibleHomeFaq } from "@/lib/home-faq";
import { egp, productsCount } from "@/lib/client";
import { recordWhatsAppClick } from "@/lib/record-whatsapp";
import { storedAttributionRef, withAttributionRef } from "@/lib/attribution";
import { saleModeOf } from "../options";
import { readCart } from "./cart";
import { StagingMessage } from "../staging-message";
import { resolveProductVideo, resolveRotation } from "@/lib/product-video";
import { ProductVideo } from "../product-video";

// Matba3ty storefront v2 (from scratch, 2026-12-20): same routes, same
// WhatsApp recording at every entry point. One primary action per page,
// no dead ends, honest preliminary prices. Home/listing receive a shell
// catalog plus server-sliced cards (I-1); the full catalog never rides
// in their HTML — search/filter/fetch-more go through /api/v1/listing.

type Item = ReturnType<typeof printIndex>[number];

/** Categories that actually have products. A shell catalog (home/listing)
 * arrives pre-filtered with empty product arrays; a full catalog (product
 * page, cart, quote) is filtered here as before. */
function visibleCategoryList(catalog: PublicCatalog) {
  const all = printIndex(catalog);
  if (!all.length) return catalog.categories;
  return catalog.categories.filter((c) =>
    all.some((p) => p.categoryId === c.id || p.otherCategories.includes(c.id)),
  );
}

export function WhatsAppIcon({ size = 22 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true" focusable="false">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
    </svg>
  );
}

const instantOf = (item: { instant: boolean; saleMode?: string }) =>
  item.instant && saleModeOf(item) !== "quote";

/** A searched quantity the product actually offers rides to its page. */
function searchedQuantity(query: string, item: CardItem): number | undefined {
  const values = query
    .replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) & 15))
    .trim()
    .split(/\s+/)
    .filter((term) => /^\d+$/.test(term));
  if (values.length !== 1) return undefined;
  const quantity = Number(values[0]);
  return item.quantities.includes(quantity) ? quantity : undefined;
}

function productPath(item: CardItem, query = "") {
  const quantity = instantOf(item) && searchedQuantity(query, item);
  return `/products/${item.slug}${quantity ? `?qty=${quantity}` : ""}`;
}

/** Lowest priced combination (or pack) for a detailed-price product. */
export function startingPrice(item: Item): number | null {
  return startingPriceInfo(item)?.price ?? null;
}

function shortBasis(basis?: string): string {
  if (!basis) return "";
  const quantity = basis.match(/(\d+) قطعة/);
  if (quantity) return `${quantity[1]} قطعة`;
  return basis.replace(/^لأصغر اختيار: /, "");
}

export function Artwork({
  kind = "cards",
  image,
  color = "#eef1f8",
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
  const [broken, setBroken] = useState(false);
  if (!image || broken) return <div className="artwork missing-photo">الصورة غير متاحة</div>;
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
        onError={() => setBroken(true)}
      />
    </div>
  );
}

/** Keep numeric ranges (2–3) reading left-to-right inside Arabic text. */
export function isolateRanges(text: string): string {
  return text.replace(/(\d+)–(\d+)/g, "\u2066$1–$2\u2069");
}

/** Meaningful Arabic alt for every cover (I-24): the owner's alt when he
 * wrote one, otherwise the product name — never an empty alt and never a
 * templated quality claim. */
function coverAlt(product: CardItem) {
  return product.imageAlt?.trim() || `صورة ${product.name} من مطبعتي`;
}

/** The one product card used everywhere: image + badge, title, price line,
 * turnaround only (owner: details live inside the product page). The whole
 * card opens the product; the link is named by the product name only. */
export function ProductCard({
  product, query = "", eager = false,
}: {
  product: CardItem;
  query?: string;
  eager?: boolean;
}) {
  const info = product.price;
  const priceId = useId();
  const searched = instantOf(product) ? searchedQuantity(query, product) : undefined;
  const turnaround = { text: product.turnaround };
  const quote = saleModeOf(product) === "quote";
  return (
    <article className="product-card" data-sale-mode={saleModeOf(product)}>
      <div className="product-picture">
        <Artwork eager={eager} kind={product.artwork} color={product.color}
          image={product.image} alt={coverAlt(product)} />
        <span className={quote ? "product-badge manual" : "product-badge"}>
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
        <p className="starting-price" id={priceId}>
          {info ? (
            <>
              <span className="from">{quote ? "يبدأ من " : "ابتداءً من "}</span>
              <strong><bdi>{egp(info.price)}</bdi></strong>{" "}
              <span className="basis">
                {searched ? <><bdi>{searched}</bdi> قطعة</> : shortBasis(info.basis)}
                {info.perPiece ? <> · <bdi>{egp(info.perPiece)}</bdi> للقطعة</> : null}
              </span>
            </>
          ) : quote ? (
            <span className="basis">السعر حسب المقاس والخامة والكمية — يُأكد على واتساب</span>
          ) : (
            <span className="basis">السعر لسه بيتظبط — اسألنا على واتساب</span>
          )}
        </p>
        <p className="card-turnaround">
          <Clock3 size={16} aria-hidden="true" />
          {isolateRanges(turnaround.text)}
        </p>
      </div>
    </article>
  );
}

function CatalogSearch({ query, locale = "ar" }: { query: string; locale?: "ar" | "en" }) {
  const en = locale === "en";
  const [draft, setDraft] = useState("");
  const [suggestions, setSuggestions] = useState<CardItem[]>([]);
  const [searched, setSearched] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const requestSeq = useRef(0);
  const id = useId();
  // Suggestions search the full catalog on the server (I-1); the form
  // itself still submits to /products?q= with no JavaScript at all.
  useEffect(() => {
    const term = draft.trim();
    if (term.length < 2) return;
    const seq = ++requestSeq.current;
    const timer = window.setTimeout(() => {
      fetch(`/api/v1/listing?${new URLSearchParams({ q: term, limit: "5" })}`)
        .then((response) => (response.ok ? response.json() : Promise.reject()))
        .then((page: ListingPage) => {
          if (requestSeq.current !== seq) return;
          setSuggestions(page.items);
          setSearched(term);
        })
        .catch(() => {
          if (requestSeq.current !== seq) return;
          setSuggestions([]);
          setSearched(term);
        });
    }, 200);
    return () => window.clearTimeout(timer);
  }, [draft]);
  return (
    <form
      role="search"
      action="/products"
      className="catalog-search"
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
        aria-label={en ? "Search print products (Arabic catalog)" : "ابحث عن مطبوعات"}
        aria-controls={suggestions.length ? id : undefined}
        aria-describedby={`${id}-hint`}
        autoComplete="off"
        placeholder={en ? "Search: cards, menus…" : "بتدور على إيه؟ كروت، منيو…"}
        maxLength={80}
        onFocus={(event) => setDraft(event.currentTarget.value)}
        onChange={(event) => setDraft(event.currentTarget.value)}
      />
      <button type="submit" aria-label={en ? "Search" : "بحث"}>
        <Search size={20} aria-hidden="true" />
      </button>
      <span id={`${id}-hint`} className="sr-only" aria-live="polite">
        {suggestions.length > 0 &&
          en ? `Search suggestions: ${suggestions.length}. Use the down arrow to move between them.` : `اقتراحات البحث: ${suggestions.length}. استخدم السهم لأسفل للتنقل بينها.`}
      </span>
      {searched && searched === draft.trim() && suggestions.length === 0 && (
        <ul id={id} aria-label={en ? "Search suggestions" : "اقتراحات البحث"} className="search-suggestions">
          <li><span>{en ? "No suggestions — press search or try a shorter word" : "مفيش اقتراحات — دوس بحث وجرّب كلمة أقصر"}</span></li>
        </ul>
      )}
      {draft.trim().length >= 2 && suggestions.length > 0 && (
        <ul id={id} aria-label={en ? "Search suggestions" : "اقتراحات البحث"} className="search-suggestions">
          {suggestions.map((item) => (
            <li key={item.id}>
              <Link
                href={productPath(item, draft)}
                onMouseDown={(event) => event.preventDefault()}
              >
                <bdi>{item.name}</bdi>
                <small>{en ? (item.saleMode === "quote" ? "Quote" : "Priced by options") : saleModeLabel(item)}</small>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}

export function Header({
  catalog, query = "", activeCategory, locale = "ar",
}: {
  catalog: PublicCatalog;
  query?: string;
  activeCategory?: string;
  locale?: "ar" | "en";
}) {
  const en = locale === "en";
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(0);
  const [compact, setCompact] = useState(false);
  const menu = useRef<HTMLButtonElement>(null);
  const navigation = useRef<HTMLElement>(null);
  const categories = visibleCategoryList(catalog);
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
  useEffect(() => {
    // Shrink the sticky header once the visitor scrolls, with a gap between
    // the two thresholds so it doesn't flicker at the boundary.
    const onScroll = () => setCompact((was) => (was ? window.scrollY > 40 : window.scrollY > 120));
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const whatsapp = catalog.settings.whatsapp;
  const stripHidden = compact && !open;
  return (
    <>
      <a className="skip" href="#main">{en ? "Skip to content" : "انتقل للمحتوى"}</a>
      {catalog.demo && (catalog.settings.home || !catalog.settings.banner) && (
        <div className="announcement">{en ? "Demo with unapproved data and prices. Do not use real details." : "نسخة تجريبية ببيانات وأسعار غير معتمدة. لا تستخدم بيانات حقيقية."}</div>
      )}
      {en && !catalog.demo && (
        <div className="announcement" lang="en" dir="ltr">
          English guide pages — ordering is completed in Arabic on WhatsApp.
        </div>
      )}
      {!en && catalog.settings.banner && (
        <div className="announcement">
          {catalog.settings.home?.announcementLink && (catalog.requestsOpen || !isQuotePath(catalog.settings.home.announcementLink))
            ? <Link href={catalog.settings.home.announcementLink}>{catalog.settings.banner}</Link>
            : !catalog.requestsOpen && catalog.settings.home?.announcementLink && isQuotePath(catalog.settings.home.announcementLink)
              ? "اطلب على واتساب وهنأكد السعر والتنفيذ معاك."
              : catalog.settings.banner}
        </div>
      )}
      <header
        className={compact && !open ? "site-header compact" : "site-header"}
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
          <Link href={en ? "/en" : "/"} className="wordmark" aria-label={en ? "Matba3ty home" : "مطبعتي الرئيسية"}>
            <Image src="/shop/logo-dark.svg" alt="مطبعتي" width={114} height={47} priority />
          </Link>
          <CatalogSearch query={query} locale={locale} />
          <nav
            ref={navigation}
            id="shop-menu"
            onClick={() => setOpen(false)}
            className={open ? "nav open" : "nav"}
            aria-label={en ? "Main menu" : "القائمة الرئيسية"}
          >
            <span className="nav-group-label">{en ? "Categories (Arabic)" : "التصنيفات"}</span>
            {categories.map((category) => (
              <Link key={category.id} href={categoryPath(category.id)} lang="ar" className="nav-category">
                {category.name}
              </Link>
            ))}
            <span className="nav-group-label">{en ? "Matba3ty" : "مطبعتي"}</span>
            <Link href="/products">{en ? "All Products" : "كل المطبوعات"}</Link>
            {catalog.requestsOpen && <Link href="/quote">{en ? "Quote" : "اطلب عرض سعر"}</Link>}
            <Link href={en ? "/en/guide" : "/guide"}>{en ? "Guide" : "إزاي تطلب؟"}</Link>
            <Link href="/track">{en ? "Track" : "تتبّع طلبك"}</Link>
            <Link href="/policies" className="nav-extra">{en ? "Shipping & order policy (Arabic)" : "الشحن وسياسة الطلبات"}</Link>
            <Link href="/contact">{en ? "Contact" : "تواصل معانا"}</Link>
            <Link href="/about" className="nav-extra">{en ? "About Matba3ty (Arabic)" : "عن مطبعتي"}</Link>
          </nav>
          <div className="header-actions">
            {catalog.cartOpen && (
              <Link className="bag" href="/cart" aria-label={en ? (count > 0 ? `Cart, ${count} items` : "Cart") : (count > 0 ? `سلة المشتريات، ${count} بند` : "سلة المشتريات")}>
                <ShoppingBag size={21} aria-hidden="true" />
                <span>{en ? "Cart" : "السلة"}</span>
                {count > 0 && <b>{count}</b>}
              </Link>
            )}
            {whatsapp && (
              <a
                className="header-whatsapp"
                href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(withAttributionRef(en ? "Hello Matba3ty, I have a question about printing." : "أهلًا مطبعتي، عندي استفسار عن الطباعة.", typeof window !== "undefined" ? storedAttributionRef() : undefined))}`}
                target="_blank" rel="noreferrer"
                aria-label={en ? "Contact us on WhatsApp" : "تواصل معنا عبر واتساب"}
                onClick={() => recordWhatsAppClick({ origin: "contact" })}
              >
                <WhatsAppIcon size={20} />
                <span>{en ? "WhatsApp" : "واتساب"}</span>
              </a>
            )}
            <button
              type="button"
              className="menu-button"
              ref={menu}
              aria-controls="shop-menu"
              onClick={() => setOpen(!open)}
              aria-expanded={open}
              aria-label={en ? (open ? "Close menu" : "Open menu") : (open ? "إغلاق القائمة" : "فتح القائمة")}
            >
              {open ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
            </button>
          </div>
        </div>
        {/* When the shrinking header hides the strip, inert takes its links
            out of keyboard focus and the accessibility tree too. */}
        {!en && <div className="category-strip" inert={stripHidden} aria-hidden={stripHidden || undefined}>
          <div className="container">
            <nav aria-label={en ? "Print categories (Arabic)" : "تصنيفات المطبوعات"}>
              {categories.map((category) => (
                <Link
                  key={category.id}
                  href={categoryPath(category.id)} lang="ar"
                  aria-current={activeCategory === category.id ? "page" : undefined}
                >
                  {category.name}
                </Link>
              ))}
            </nav>
          </div>
        </div>}
      </header>
    </>
  );
}

export function Footer({ catalog, locale = "ar", hideFloating = false }: {
  catalog: PublicCatalog;
  locale?: "ar" | "en";
  hideFloating?: boolean;
}) {
  const en = locale === "en";
  const categories = visibleCategoryList(catalog);
  const whatsapp = catalog.settings.whatsapp;
  return (
    <footer className="footer">
      <div className="container footer-grid">
        <div>
          <Link href={en ? "/en" : "/"} className="wordmark" aria-label={en ? "Matba3ty home" : "مطبعتي الرئيسية"}>
            <Image src="/shop/logo-white.svg" alt="مطبعتي" width={114} height={47} />
          </Link>
          <p>{en ? "Print everything from one place — choose, see the price, and confirm on WhatsApp. Ordering is completed in Arabic." : (catalog.settings.home?.footer ?? "اطبع كل حاجة من مكان واحد — اختار، شوف السعر، واطلب على واتساب.")}</p>
          {catalog.settings.home?.social && <a href={catalog.settings.home.social}>{en ? "Follow us ↖" : "تابعنا ↖"}</a>}
        </div>
        <nav aria-label={en ? "Categories (Arabic)" : "التصنيفات"}>
          <h3>{en ? "Print products (Arabic)" : "المطبوعات"}</h3>
          {categories.map((category) => (
            <Link key={category.id} href={categoryPath(category.id)} lang="ar">{category.name}</Link>
          ))}
        </nav>
        <nav aria-label={en ? "Help" : "مساعدة"}>
          <h3>{en ? "Help" : "خلّينا نساعدك"}</h3>
          <Link href={en ? "/en/guide" : "/guide"}>{en ? "Guide & prepare artwork" : "إزاي تطلب وتجهّز تصميمك؟"}</Link>
          {catalog.requestsOpen && <Link href="/quote">{en ? "Quote" : "اطلب عرض سعر"}</Link>}
          <Link href="/track">{en ? "Track" : "تتبّع طلبك"}</Link>
          <Link href="/policies">{en ? "Shipping & order policy (Arabic)" : "الشحن وسياسة الطلبات"}</Link>
          <Link href="/about">{en ? "About Matba3ty (Arabic)" : "عن مطبعتي"}</Link>
        </nav>
        <div>
          <h3>{en ? "Contact" : "على تواصل"}</h3>
          <StagingMessage channel="whatsapp" />
          <StagingMessage channel="email" />
          {whatsapp && (
            <a
              href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(withAttributionRef(en ? "Hello Matba3ty, I have a question about printing." : "أهلًا مطبعتي، عندي استفسار عن الطباعة.", typeof window !== "undefined" ? storedAttributionRef() : undefined))}`}
              target="_blank" rel="noreferrer"
              onClick={() => recordWhatsAppClick({ origin: "contact" })}
            >
              {en ? "Message us on WhatsApp ↖" : "كلّمنا واتساب ↖"}
            </a>
          )}
          {catalog.settings.email && (
            <a href={`mailto:${catalog.settings.email}`}><bdi dir="ltr">{catalog.settings.email}</bdi></a>
          )}
          <Link href="/contact">{en ? "Contact options (Arabic)" : "طرق التواصل"}</Link>
          {en
            ? <Link href="/" lang="ar" dir="rtl">العربية</Link>
            : <Link href="/en" lang="en">English</Link>}
          <Link href="/install">{en ? "Install the app (Arabic)" : "تثبيت التطبيق"}</Link>
          {catalog.settings.address && <p>{catalog.settings.address}</p>}
        </div>
      </div>
      <div className="container copyright">
        <span>{en ? `© ${new Date().getFullYear()} Matba3ty. All rights reserved.` : `© ${new Date().getFullYear()} مطبعتي. كل الحقوق محفوظة.`}</span>
        <span>
          {en ? "Ordering, confirmation and payment are arranged on WhatsApp" : "الطلب والتأكيد وطريقة الدفع على واتساب"}
          {whatsapp && <> <bdi dir="ltr">+{whatsapp}</bdi></>}
        </span>
      </div>
      {whatsapp && !hideFloating && (
        <a
          className="floating-whatsapp"
          href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(withAttributionRef(locale === "en" ? "Hello Matba3ty, I have a question about printing." : "أهلًا مطبعتي، عندي استفسار عن الطباعة.", typeof window !== "undefined" ? storedAttributionRef() : undefined))}`}
          target="_blank"
          rel="noreferrer"
          aria-label={locale === "en" ? "Contact us on WhatsApp" : "تواصل معنا عبر واتساب"}
          title={locale === "en" ? "Contact us on WhatsApp" : "تواصل معنا عبر واتساب"}
          onClick={() => recordWhatsAppClick({ origin: "floating" })}
        >
          <WhatsAppIcon size={30} />
        </a>
      )}
    </footer>
  );
}

export function StoreFrame({
  catalog, children, locale = "ar", hideFloating = false, activeCategory,
}: {
  catalog: PublicCatalog;
  children: React.ReactNode;
  locale?: "ar" | "en";
  hideFloating?: boolean;
  activeCategory?: string;
}) {
  return (
    <>
      <Header catalog={catalog} activeCategory={activeCategory} locale={locale} />
      <main id="main" className="container" style={{ paddingBottom: 72 }}>
        {children}
      </main>
      <Footer catalog={catalog} locale={locale} hideFloating={hideFloating} />
    </>
  );
}

export function RelatedProducts({ catalog, product }: {
  catalog: PublicCatalog;
  product: { id: string; categoryId: string };
}) {
  const related = printIndex(catalog)
    .filter((item) => item.id !== product.id && item.categoryId === product.categoryId)
    .slice(0, 4);
  if (!related.length) return null;
  return (
    <section className="related-products" aria-label="منتجات ذات صلة">
      <h2>ممكن يعجبك كمان</h2>
      <div className="product-grid">
        {related.map((item) => (
          <ProductCard key={item.id} product={cardItem(item, catalog)} eager />
        ))}
      </div>
    </section>
  );
}

export function ProductPhotos({ product }: { product: Listing }) {
  const images = productGallery(product);
  const [active, setActive] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const touchX = useRef<number | null>(null);
  const current = images[Math.min(active, images.length - 1)];
  const move = (step: number) => {
    setZoomed(false);
    setActive((value) => (value + step + images.length) % images.length);
  };
  if (!current) return <Artwork kind={product.artwork} color={product.color} alt={product.name} />;
  return (
    <div>
      <div
        className={`gallery-main${zoomed ? " gallery-zoomed" : ""}`}
        role="group"
        aria-label={`صور ${product.name}`}
        tabIndex={images.length > 1 ? 0 : undefined}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft") move(1);
          if (event.key === "ArrowRight") move(-1);
        }}
        onTouchStart={(event) => { touchX.current = event.touches[0].clientX; }}
        onTouchEnd={(event) => {
          if (touchX.current === null || images.length < 2) return;
          const dx = event.changedTouches[0].clientX - touchX.current;
          touchX.current = null;
          if (Math.abs(dx) > 40) move(dx < 0 ? 1 : -1);
        }}
      >
        <Artwork eager alt={current.alt} kind={product.artwork} color={product.color} image={current.id} />
        {images.length > 1 && (
          <>
            <button type="button" className="gallery-arrow gallery-prev" aria-label="الصورة اللي قبلها" onClick={() => move(-1)}>›</button>
            <button type="button" className="gallery-arrow gallery-next" aria-label="الصورة اللي بعدها" onClick={() => move(1)}>‹</button>
            <span className="gallery-counter" aria-live="polite">{active + 1} / {images.length} · {current.label}</span>
          </>
        )}
      </div>
      <p className="gallery-disclosure">الصور للتوضيح، والمنتج النهائي حسب اختياراتك وتصميمك.</p>
      <div className="row gallery-tools">
        <button type="button" className="text-link" aria-pressed={zoomed}
          onClick={() => setZoomed((value) => !value)}>
          {zoomed ? "تصغير الصورة" : "تكبير الصورة"}
        </button>
        <a className="text-link" href={imagePath(current.id)} target="_blank" rel="noopener">عرض الصورة بحجم أكبر ↖</a>
      </div>
      {images.length > 1 && (
        <div className="gallery">
          {images.map((image, index) => (
            <button type="button" key={image.id} aria-pressed={index === active}
              aria-label={image.label}
              onClick={() => { setActive(index); setZoomed(false); }}>
              <Artwork eager thumbnail image={image.id} kind={product.artwork} alt={image.label} />
            </button>
          ))}
        </div>
      )}
      <ProductMotion product={product} />
    </div>
  );
}

/** Illustrative motion under the gallery: short loop and Blender
 * rotation where one exists. Product pages only — cards stay
 * image/title/price/turnaround. (Interactive 3D viewer removed
 * 2026-12-23 at the owner's direction.) */
export function ProductMotion({ product }: { product: Listing }) {
  const video = resolveProductVideo(product);
  const rotation = resolveRotation(product);
  if (!video && !rotation) return null;
  return (
    <section className="product-motion" aria-label={`فيديو ومعاينة ${product.name}`}>
      {video && <ProductVideo video={video} productName={product.name} />}
      {rotation && rotation.src !== video?.src && (
        <ProductVideo video={rotation} productName={product.name} />
      )}
    </section>
  );
}

/* ---------- Home: 9 single-purpose sections, no card repetition ---------- */
function HeroVisual({ pieces, image }: { pieces: CardItem[]; image?: string }) {
  return (
    <div className="hero-visual" aria-hidden="true">
      <span className="hero-visual-glow" />
      {image ? (
        <div className="hero-piece hero-piece-1" style={{ width: "88%" }}>
          <Artwork eager hero image={image} alt="" />
        </div>
      ) : (
        pieces.map((piece, index) => (
          <div key={piece.id} className={`hero-piece hero-piece-${index + 1}`}>
            <Artwork eager={index === 0} kind={piece.artwork} image={piece.image} alt="" />
          </div>
        ))
      )}
      <span className="hero-visual-chip">إجمالي الطباعة ظاهر قبل الطلب · أكد على واتساب</span>
    </div>
  );
}



function HomeSections({ catalog, content, slice }: {
  catalog: PublicCatalog;
  content?: HomeContent;
  slice: HomeSlice;
}) {
  const categories = visibleCategoryList(catalog);
  const whatsapp = catalog.settings.whatsapp;
  const safe = (href: string) =>
    (!catalog.requestsOpen && isQuotePath(href)) ||
    (href.startsWith("/products/") && !slice.slugs.some((slug) => href === `/products/${slug}`))
      ? "/products"
      : href === "/#products" ? "/products" : href;
  const headline = content?.headline || (catalog.demo ? "عايز تطبع إيه؟" : catalog.settings.headline || "اطبع كل حاجة من مكان واحد");
  const lead = content?.description || catalog.settings.description ||
    "اختار مطبوعاتك، شوف السعر وانت بتختار، واطلب على واتساب. شغل خاص؟ اطلب عرض سعر وهنأكد معاك كل حاجة قبل التنفيذ.";
  const featured = slice.featured;
  const anchorOf = (piece?: CardItem) =>
    piece?.price ? { price: piece.price.price, quantity: 100, unitLabel: "" } : null;
  const faq = visibleHomeFaq(content?.faq, {
    cards: anchorOf(slice.heroPieces[0]),
    flyers: anchorOf(slice.heroPieces[1]),
  });
  const designCategory = categories.find((c) => c.id === "design-services");
  const sectorCards = sectors
    .map((sector) => ({ ...sector, count: slice.sectorCounts[sector.id] ?? 0 }))
    .filter((sector) => sector.count >= 3)
    .slice(0, 6);
  const waHref = (text: string) => whatsapp
    ? `https://wa.me/${whatsapp}?text=${encodeURIComponent(withAttributionRef(text, typeof window !== "undefined" ? storedAttributionRef() : undefined))}`
    : undefined;

  return (
    <>
      {/* 1 — Hero: one promise, two actions */}
      <div className="hero-band">
        <section className="container hero">
          <div className="hero-copy">
            <h1>أسرع طباعة <span className="gold">بدون تعقيد</span></h1>
            {headline !== "أسرع طباعة بدون تعقيد" && headline !== "اطبع كل حاجة من مكان واحد" && <p className="hero-headline">{headline}</p>}
            <p>{lead}</p>
            <div className="hero-actions">
              <Link href={content ? safe(content.link) : "/products"} className="button">
                {content?.button || "اتفرج على المطبوعات"} <ChevronLeft size={20} aria-hidden="true" />
              </Link>
              {catalog.requestsOpen ? (
                <Link href={content?.secondary ? safe(content.secondaryLink) : "/quote"} className="button secondary">
                  {content?.secondary || "اطلب عرض سعر"}
                </Link>
              ) : waHref("أهلًا مطبعتي، عايز أطلب مطبوعات.") && (
                <a className="button secondary" href={waHref("أهلًا مطبعتي، عايز أطلب مطبوعات.")}
                  target="_blank" rel="noreferrer"
                  onClick={() => recordWhatsAppClick({ origin: "home" })}>
                  <WhatsAppIcon size={20} /> أكد على واتساب
                </a>
              )}
            </div>
            {(slice.heroPieces[0]?.price || slice.heroPieces[1]?.price) && (
              <p className="hero-price-anchor">
                {slice.heroPieces[0]?.price && <>كروت شخصية من <strong>{slice.heroPieces[0].price.price} جنيه للمية</strong></>}
                {slice.heroPieces[0]?.price && slice.heroPieces[1]?.price && " · "}
                {slice.heroPieces[1]?.price && <>فلاير من <strong>{slice.heroPieces[1].price.price} جنيه للمية</strong></>}
              </p>
            )}
          </div>
          <HeroVisual pieces={slice.heroPieces} image={content?.heroImage || undefined} />
        </section>
      </div>

      {/* 2 — Trust strip: facts only */}
      <div className="trust-strip">
        <ul className="container trust-strip-list">
          <li><Sparkles size={20} aria-hidden="true" /> اختيارات بسيطة بلغة واضحة</li>
          <li><BadgeCheck size={20} aria-hidden="true" /> سعر المنتجات الجاهزة بيظهر وانت بتختار، قبل الشحن</li>
          <li><MessageCircle size={20} aria-hidden="true" /> تأكيد سريع على واتساب قبل التنفيذ</li>
          <li><Palette size={20} aria-hidden="true" /> معندكش تصميم؟ نساعدك</li>
        </ul>
      </div>

      {/* 3 — Categories, compact */}
      <section className="home-section container" id="categories" aria-label="تصنيفات المطبوعات">
        <div className="section-head">
          <div>
            <span className="eyebrow">اتصفح بسرعة</span>
            <h2>{content?.categoryTitle || "اتصفح حسب التصنيف"}</h2>
          </div>
          <Link className="text-link" href="/products">كل المطبوعات ({slice.total}) ↖</Link>
        </div>
        <nav className="category-cards">
          {categories.map((category) => {
            const count = slice.categoryCounts[category.id] ?? 0;
            const cover = slice.categoryCovers[category.id];
            return (
              <Link key={category.id} href={categoryPath(category.id)} className="category-card"
                aria-label={`${category.name} — ${productsCount(count)}`}>
                {cover && <Artwork thumbnail kind={cover.artwork} color={cover.color} image={cover.image} alt="" />}
                <span className="category-card-body">
                  <strong>{category.name}</strong>
                  <span className="count">{productsCount(count)}</span>
                </span>
              </Link>
            );
          })}
        </nav>
      </section>

      {/* 5 — Featured products, once */}
      <section className="home-section container" id="products" aria-label="منتجات مختارة">
        <div className="section-head">
          <div>
            <span className="eyebrow">ابدأ من هنا</span>
            <h2>{content?.featuredTitle || "منتجات مختارة"}</h2>
            <p>سعر حسب المواصفات للمنتجات الجاهزة، أو عرض سعر للشغل الخاص.</p>
          </div>
          <Link className="button secondary" href="/products">اعرض كل المطبوعات</Link>
        </div>
        <div className="product-grid">
          {featured.map((product, index) => (
            <ProductCard key={product.id} product={product} eager={index < 8} />
          ))}
        </div>
      </section>

      {/* 6 — Sectors: shop by your work */}
      {sectorCards.length > 0 && (
        <section className="home-section container" aria-label="بتطبع لمين">
          <div className="section-head">
            <div>
              <span className="eyebrow">حسب شغلك</span>
              <h2>بتطبع لمين؟</h2>
              <p>تجميعات جاهزة من منتجاتنا حسب نشاطك، عشان توصل للي محتاجه بسرعة.</p>
            </div>
          </div>
          <div className="sector-cards">
            {sectorCards.map((sector) => (
              <Link key={sector.id} href={`/products?sector=${sector.id}`} className="sector-card">
                <h3>{sector.name}</h3>
                <p>{sector.description}</p>
                <span className="sector-link">
                  شوف {productsCount(sector.count)} <ArrowUpLeft size={18} aria-hidden="true" />
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* 7 — Design help */}
      <section className="home-section container" aria-label="مساعدة في التصميم">
        <div className="design-band">
          <div>
            <h2>التصميم مش هيعطّلك</h2>
            <p>
              عندك تصميم جاهز؟ ابعته وهنراجعه قبل الطباعة. معندكش؟ اطلب تصميم
              لوجو أو هوية أو مطبوعات، أو كلمنا واتساب وهنظبطهالك.
            </p>
          </div>
          <div className="row">
            {designCategory && (
              <Link className="button" href={categoryPath(designCategory.id)}>خدمات التصميم</Link>
            )}
            {waHref("أهلًا مطبعتي، محتاج مساعدة في التصميم.") && (
              <a className="button whatsapp" href={waHref("أهلًا مطبعتي، محتاج مساعدة في التصميم.")}
                target="_blank" rel="noreferrer"
                onClick={() => recordWhatsAppClick({ origin: "home", notes: "محتاج مساعدة في التصميم" })}>
                <WhatsAppIcon size={20} /> كلمنا واتساب
              </a>
            )}
          </div>
        </div>
      </section>

      {/* Owner promo (only when the owner wrote one) */}
      {content?.promoTitle && (
        <section className="home-section container" aria-label="عرض خاص">
          <Link href={safe(content.promoLink)} className="design-band" style={{ background: "var(--magenta-50)", borderColor: "var(--magenta-600)" }}>
            <div>
              <h2>{content.promoTitle}</h2>
              {content.promoText && <p>{content.promoText}</p>}
            </div>
            <span className="button">شوف التفاصيل</span>
          </Link>
        </section>
      )}

      {/* 8 — FAQ, short */}
      <section className="home-section container" aria-label="أسئلة شائعة">
        <div className="section-head">
          <div>
            <span className="eyebrow">قبل ما تطلب</span>
            <h2>{content?.faqTitle || "أسئلة شائعة"}</h2>
          </div>
          <Link className="text-link" href="/policies">الشحن وسياسة الطلبات ↖</Link>
        </div>
        <div className="faq-list">
          {faq.slice(0, 6).map((item, index) => (
            <details key={index}>
              <summary>{item.question}</summary>
              <p className="muted">{item.answer}</p>
            </details>
          ))}
        </div>
      </section>

      {/* 9 — Final human alternative */}
      <section className="home-section container" aria-label="تواصل معانا">
        <div className="final-cta">
          <h2>مش لاقي اللي بتدور عليه؟</h2>
          <p>ابعت لنا نوع المطبوعات والكمية على واتساب، وهنأكد السعر والتنفيذ معاك.</p>
          {waHref("أهلًا مطبعتي، بدور على مطبوعات ومش لاقيها في الموقع.") ? (
            <a className="button whatsapp" href={waHref("أهلًا مطبعتي، بدور على مطبوعات ومش لاقيها في الموقع.")}
              target="_blank" rel="noreferrer"
              onClick={() => recordWhatsAppClick({ origin: "home", notes: "مش لاقي المنتج في الموقع" })}>
              <WhatsAppIcon size={20} /> كلمنا على واتساب
            </a>
          ) : (
            <Link className="button" href="/contact">تواصل مع مطبعتي</Link>
          )}
        </div>
      </section>
    </>
  );
}

/** Owner home-editor preview: the exact v2 home with draft content. */
export function HomePreview({ catalog, content }: { catalog: PublicCatalog; content: HomeContent }) {
  return (
    <HomeSections
      catalog={catalog}
      content={content}
      slice={homeSlice(catalog, content.featured)}
    />
  );
}

/* ---------- Listing: category / search / sector / all products ---------- */
function Listing({
  catalog, category, query, sector, allProducts, initial,
}: {
  catalog: PublicCatalog;
  category?: string;
  query: string;
  sector?: string;
  allProducts?: boolean;
  /** First card page, sliced on the server (I-1). */
  initial: ListingPage;
}) {
  const [mode, setMode] = useState<ListingMode>("all");
  const [sort, setSort] = useState<ListingSort>("default");
  const [sectorId, setSectorId] = useState(sector ?? "");
  const [days, setDays] = useState("");
  const [quantity, setQuantity] = useState<ListingQuantity>("all");
  const [items, setItems] = useState<CardItem[]>(initial.items);
  const [total, setTotal] = useState(initial.total);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const requestSeq = useRef(0);
  const categories = visibleCategoryList(catalog);
  const activeCategory = categories.find((c) => c.id === category);
  const activeSector = sectors.find((s) => s.id === sectorId);
  const filters = {
    q: query || undefined,
    category,
    sector: sectorId || undefined,
    mode,
    sort,
    maxDays: days ? Number(days) : undefined,
    quantity,
  };
  async function load(offset: number, append: boolean) {
    const seq = ++requestSeq.current;
    setBusy(true);
    setFailed(false);
    try {
      const params = listingQueryParams({ ...filters, offset });
      const response = await fetch(`/api/v1/listing?${params}`);
      if (!response.ok) throw new Error("listing");
      const page = (await response.json()) as ListingPage;
      if (requestSeq.current !== seq) return;
      setTotal(page.total);
      setItems((previous) => (append ? [...previous, ...page.items] : page.items));
    } catch {
      if (requestSeq.current === seq) setFailed(true);
    } finally {
      if (requestSeq.current === seq) setBusy(false);
    }
  }
  // Filter/sort changes refetch from the server, which searches the full
  // catalog; the first render already carries the server-sliced page.
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    void load(0, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, sort, sectorId, days, quantity]);
  const title = query
    ? <>نتائج البحث عن «<bdi>{query}</bdi>»</>
    : activeSector ? activeSector.name
    : activeCategory ? activeCategory.name
    : "كل المطبوعات";
  const lead = activeSector?.description || activeCategory?.description ||
    (query ? "لو ملقيتش اللي بتدور عليه، جرّب كلمة أقصر أو كلمنا واتساب وهنساعدك."
      : "اختار منتج عشان تشوف اختياراته وسعره، أو اطلب عرض سعر لشغل خاص.");
  const whatsapp = catalog.settings.whatsapp;
  const filtered = mode !== "all" || sectorId !== (sector ?? "") || days !== "" || quantity !== "all";
  return (
    <>
      <div className="container listing-head">
        <nav className="breadcrumb" aria-label="مسار التنقل" style={{ paddingTop: 0 }}>
          <Link href="/">الرئيسية</Link> <span aria-hidden="true">/</span>{" "}
          {activeCategory || activeSector || query
            ? <><Link href="/products">المطبوعات</Link> <span aria-hidden="true">/</span> <span aria-current="page">{query ? "البحث" : activeSector?.name ?? activeCategory?.name}</span></>
            : <span aria-current="page">كل المطبوعات</span>}
        </nav>
        <h1 className="page-title">{title}</h1>
        <p className="lead">{lead}</p>
        {activeCategory && (
          <p className="card-turnaround">
            <Clock3 size={16} aria-hidden="true" />
            {isolateRanges(activeCategory.id === "flyers-brochures" ? "وقت التنفيذ يُؤكد على واتساب حسب الشغل" : turnaroundFor({ categoryId: activeCategory.id }, activeCategory).text)}
          </p>
        )}
      </div>
      <div className="container">
        <nav className="chip-row" aria-label="تصنيفات المطبوعات">
          <Link className="chip" href="/products" aria-current={allProducts && !category && !sectorId ? "page" : undefined}>
            الكل
          </Link>
          {categories.map((item) => (
            <Link key={item.id} className="chip" href={categoryPath(item.id)}
              aria-current={category === item.id ? "page" : undefined}>
              {item.name}
            </Link>
          ))}
        </nav>
        <div className="listing-tools">
          <p className="result-count" role="status">
            {busy ? "جاري التحميل…" : productsCount(total)}
          </p>
          <div className="filters">
            <label>
              حسب شغلك
              <select aria-label="تصفية حسب القطاع" value={sectorId}
                onChange={(e) => setSectorId(e.target.value)}>
                <option value="">كل القطاعات</option>
                {sectors.map((item) => (
                  <option key={item.id} value={item.id}>{item.name}</option>
                ))}
              </select>
            </label>
            <label>
              طريقة التسعير
              <select aria-label="طريقة عرض السعر" value={mode}
                onChange={(e) => setMode(e.target.value as ListingMode)}>
                <option value="all">كل المنتجات</option>
                <option value="detailed">سعر جاهز حسب اختيارك</option>
                <option value="quote">سعر بعد مراجعة التفاصيل</option>
              </select>
            </label>
            <label>
              وقت التنفيذ
              <select aria-label="تصفية حسب وقت التنفيذ" value={days}
                onChange={(e) => setDays(e.target.value)}>
                <option value="">كل الأوقات</option>
                <option value="2">يومين أو أقل</option>
                <option value="3">3 أيام أو أقل</option>
                <option value="7">أسبوع أو أقل</option>
              </select>
            </label>
            <label>
              الكمية
              <select aria-label="تصفية حسب الكمية" value={quantity}
                onChange={(e) => setQuantity(e.target.value as ListingQuantity)}>
                <option value="all">كل الكميات</option>
                <option value="small">كميات صغيرة متاحة</option>
                <option value="large">كميات كبيرة متاحة</option>
              </select>
            </label>
            <label>
              الترتيب
              <select aria-label="ترتيب المنتجات" value={sort}
                onChange={(e) => setSort(e.target.value as ListingSort)}>
                <option value="default">الترتيب المقترح</option>
                <option value="price-asc">السعر من الأقل</option>
                <option value="price-desc">السعر من الأعلى</option>
                <option value="name">حسب الاسم</option>
                <option value="minimum">أقل كمية أولًا</option>
              </select>
            </label>
          </div>
        </div>
        {failed && (
          <div className="panel stack no-results" role="alert">
            <h2>حصلت مشكلة في تحميل المنتجات</h2>
            <p className="muted">اتأكد من النت وجرّب تاني.</p>
            <div className="row" style={{ justifyContent: "center" }}>
              <button type="button" className="button secondary" onClick={() => void load(0, false)}>
                جرّب تاني
              </button>
            </div>
          </div>
        )}
        {!failed && items.length ? (
          <>
            <div className="product-grid" aria-busy={busy}>
              {items.map((product, index) => (
                <ProductCard key={product.id} product={product}
                  query={query} eager={index < 8} />
              ))}
            </div>
            {total > items.length && (
              <p className="show-more">
                <button type="button" className="button secondary" disabled={busy}
                  onClick={() => void load(items.length, true)}>
                  {busy ? "جاري التحميل…" : `اعرض منتجات أكتر (${total - items.length} فاضل)`}
                </button>
              </p>
            )}
          </>
        ) : !failed && !busy ? (
          <div className="panel stack no-results">
            <h2>{query ? <>ملقيناش «<bdi>{query}</bdi>»</> : "مفيش منتجات هنا دلوقتي"}</h2>
            <p className="muted">
              {filtered
                ? "جرّب تخفف الفلاتر أو تغيّر التصنيف، أو ابعتلنا اللي محتاجه على واتساب وهنساعدك."
                : "جرّب كلمة أقصر أو غيّر التصنيف، أو ابعتلنا اللي محتاجه على واتساب وهنساعدك."}
            </p>
            <div className="row" style={{ justifyContent: "center" }}>
              <Link href="/products" className="button secondary">
                شوف كل المطبوعات
              </Link>
              {whatsapp && (
                <a className="button whatsapp" target="_blank" rel="noreferrer"
                  href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(withAttributionRef(query ? `أهلًا مطبعتي، بدور على «${query}» ومش لاقيه في الموقع.` : "أهلًا مطبعتي، محتاج مساعدة في اختيار مطبوعات.", typeof window !== "undefined" ? storedAttributionRef() : undefined))}`}
                  onClick={() => recordWhatsAppClick({ origin: "home", notes: query ? `بحث بلا نتائج: ${query}` : "قائمة فاضية" })}>
                  <WhatsAppIcon size={20} /> اسألنا على واتساب
                </a>
              )}
            </div>
          </div>
        ) : null}
        {activeCategory?.description && (
          <section className="reading" style={{ paddingTop: 48 }} aria-label={`عن ${activeCategory.name}`}>
            <h2 style={{ fontSize: 22, marginBottom: 12 }}>طباعة {activeCategory.name} في مصر</h2>
            <p className="muted">{activeCategory.description}</p>
            <p className="muted" style={{ marginTop: 12 }}>
              اختار المنتج واختياراتك بلغة بسيطة، شوف السعر الظاهر، واطلب على
              واتساب — بنأكد معاك السعر النهائي والتنفيذ قبل ما نبدأ.
            </p>
          </section>
        )}
      </div>
    </>
  );
}

export function Home({
  catalog, category, query, categoryPage = false, sector, allProducts = false, slice, initial,
}: {
  /** Shell catalog on home/listing pages (see lib/listing shellCatalog). */
  catalog: PublicCatalog;
  category?: string;
  query: string;
  categoryPage?: boolean;
  sector?: string;
  allProducts?: boolean;
  slice?: HomeSlice;
  initial?: ListingPage;
}) {
  void categoryPage;
  const listing = Boolean(category || query || sector || allProducts);
  return (
    <>
      <Header catalog={catalog} query={query} activeCategory={category ?? (allProducts ? "all" : undefined)} />
      <main id="main">
        {listing ? (
          <div style={{ paddingBottom: 72 }}>
            <Listing
              catalog={catalog}
              category={category}
              query={query}
              sector={sector}
              allProducts={allProducts}
              initial={initial ?? { items: [], total: 0 }}
            />
          </div>
        ) : (
          <HomeSections
            catalog={catalog}
            content={catalog.settings.home}
            slice={slice ?? homeSlice(catalog)}
          />
        )}
      </main>
      <Footer catalog={catalog} />
    </>
  );
}
