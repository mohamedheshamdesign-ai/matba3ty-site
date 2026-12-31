"use client";
import { WhatsAppIcon } from "./icons";
import { FOOTER_LINE, homeCopy, SECTORS_TITLE, SLOGAN } from "@/lib/home-copy";
import Link from "next/link";
import Image from "next/image";
import { otherSocialPage } from "@/lib/social";
import { SocialLinks } from "./social-links";
import { usePathname } from "next/navigation";
import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  Building2, CakeSlice, ChevronLeft, ChevronRight, Clock3, Coffee, Gift, House, LayoutGrid, Megaphone,
  Menu, Palette, PenTool, Presentation, Search, ShoppingBag, SlidersHorizontal, Stethoscope, Store,
  UtensilsCrossed, X, ZoomIn, ZoomOut,
} from "lucide-react";
import type { PublicCatalog } from "@/lib/pricing";
import type { HomeContent } from "@/lib/home-content";
import { isQuotePath, printIndex, saleModeLabel, shortBasis, type Listing } from "@/lib/discovery";
import {
  homeSlice, listingQueryParams,
  type CardItem, type HomeSlice, type ListingMode, type ListingPage,
  type ListingQuantity, type ListingSort, type StarterList,
} from "@/lib/listing";
import { categoryPath, homeSectors, OFFERS_CATEGORY, sectors } from "@/lib/categories";
import { starterPath } from "@/lib/starters";
import { imageSources, isBundledImage, productGallery, type ImageFocus } from "@/lib/product-image";
import { forQuantity, visibleHomeFaq } from "@/lib/home-faq";
import { egp, offersCount, productsCount } from "@/lib/client";
import { isolateRanges } from "@/lib/display-text";
import { whatsappUrl } from "@/lib/whatsapp-order";
import { WhatsAppLeadLink } from "../whatsapp-lead-link";
import { saleModeOf } from "../options";
import { readCart } from "./cart";
import { track } from "@/lib/tracking/track";
import { ConsentLink } from "../analytics";
import { StagingMessage } from "../staging-message";
import { resolveProductVideo, resolveRotation } from "@/lib/product-video";
import { ProductVideo } from "../product-video";
import { lifePhotoOf, sectorPhotos } from "@/lib/life-photos";
import { HeroShowcase } from "./hero-showcase";
import { SectorBundle } from "./sector-bundle";
import { InTurn, useCalm } from "./motion";

// Matba3ty storefront v2 (from scratch, 2026-12-20): same routes, same
// WhatsApp recording at every entry point. One primary action per page,
// no dead ends, honest preliminary prices. Home/listing receive a shell
// catalog plus server-sliced cards (I-1); the full catalog never rides
// in their HTML — search/filter/fetch-more go through /api/v1/listing.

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

const greeting = (en: boolean) =>
  en ? "Hello Matba3ty, I have a question about printing." : "أهلًا مطبعتي، عندي استفسار عن الطباعة.";

const instantOf = (item: { instant: boolean; saleMode?: string }) =>
  item.instant && saleModeOf(item) !== "quote";

export { WhatsAppIcon };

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

/** How wide each picture is on screen, so the browser picks the smallest copy
 * that is still sharp. Keep in step with shop.css. */
const SIZES = {
  card: "(max-width:719px) calc(50vw - 22px), (max-width:1099px) 31vw, 290px",
  main: "(max-width:899px) calc(100vw - 32px), 620px",
  cover: "(max-width:1199px) 22vw, 140px",
  thumb: "96px",
};

export function Artwork({
  kind = "cards",
  image,
  color = "#eef1f8",
  hero = false,
  size = "card",
  eager = false,
  priority = false,
  fade = false,
  focus,
  alt = "",
}: {
  kind?: string;
  image?: string;
  color?: string;
  hero?: boolean;
  size?: keyof typeof SIZES;
  /** Load now instead of when scrolled near. */
  eager?: boolean;
  /** The one image the page is waiting for: fetched before the others. */
  priority?: boolean;
  /** Appears softly once it is loaded, over what is already there. */
  fade?: boolean;
  /** The part of the picture that must stay when its edges are cut. */
  focus?: ImageFocus;
  alt?: string;
}) {
  const [broken, setBroken] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const picture = useRef<HTMLImageElement>(null);
  // A picture that failed or finished before React was ready is asked again.
  useEffect(() => {
    const element = picture.current;
    if (!element?.complete || !element.currentSrc) return;
    if (element.naturalWidth) setLoaded(true);
    else setBroken(true);
  }, []);
  if (!image || broken) return <div className="artwork missing-photo">الصورة غير متاحة</div>;
  return (
    <div
      className={`artwork art-${kind} ${hero ? "hero-art" : ""}`}
      style={{ backgroundColor: color }}
      aria-hidden={!alt}
    >
      {/* A plain <img>: the paid image service stays off, and the small
          copies are made at build time (product-image.ts, imageSources). */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={picture}
        sizes={hero ? SIZES.main : SIZES[size]}
        {...imageSources(image)}
        alt={alt}
        decoding="async"
        fetchPriority={priority ? "high" : "auto"}
        loading={eager || priority ? "eager" : "lazy"}
        style={focus ? { objectPosition: `${focus.x}% ${focus.y}%` } : undefined}
        data-fade={fade ? (loaded ? "in" : "wait") : undefined}
        onLoad={() => setLoaded(true)}
        onError={() => setBroken(true)}
      />
    </div>
  );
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
  const calm = useCalm();
  // The second picture is downloaded only when a mouse rests on the card.
  const [peek, setPeek] = useState(false);
  return (
    <article className="product-card" data-sale-mode={saleModeOf(product)}
      onPointerEnter={product.secondImage && !calm ? (event) => { if (event.pointerType === "mouse") setPeek(true); } : undefined}>
      <div className="product-picture">
        <Artwork eager={eager} kind={product.artwork} color={product.color} focus={product.imageFocus}
          image={product.image} alt={coverAlt(product)} />
        {peek && !calm && <div className="product-peek"><Artwork eager fade image={product.secondImage} /></div>}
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
              {!product.contents && <span className="from">{quote ? "يبدأ من " : "ابتداءً من "}</span>}
              <strong><bdi>{egp(info.price)}</bdi></strong>{" "}
              <span className="basis">
                {searched ? <><bdi>{searched}</bdi> قطعة</> : shortBasis(info.basis)}
                {product.size && <> · <bdi>{product.size}</bdi></>}
              </span>
            </>
          ) : (
            <strong className="ask">{quote ? "اطلب عرض سعر" : "السعر على واتساب"}</strong>
          )}
        </p>
        {product.contents && <p className="card-contents">{product.contents}</p>}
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
  const [searchFailed, setSearchFailed] = useState(false);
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
          setSearchFailed(false);
        })
        .catch(() => {
          if (requestSeq.current !== seq) return;
          setSuggestions([]);
          setSearched(term);
          setSearchFailed(true);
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
        if (draft.trim().length < 2 || event.nativeEvent.isComposing) return;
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
        <ul aria-label={en ? "Search suggestions" : "اقتراحات البحث"} className="search-suggestions" role="status">
          <li><span>{searchFailed
            ? (en ? "Search is not responding — press search to try again" : "البحث مش بيرد دلوقتي — دوس بحث وجرّب تاني")
            : (en ? "No suggestions — press search or try a shorter word" : "مفيش اقتراحات — دوس بحث وجرّب كلمة أقصر")}</span></li>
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

/** Lines in this browser's cart, kept in step with every change. */
function useCartCount() {
  const [count, setCount] = useState(0);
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
  return count;
}

/** App-style bar at the thumb on phones: the four places customers go.
 * Product pages hide it, because the order bar lives there. */
function PhoneTabs({ catalog, en }: { catalog: PublicCatalog; en: boolean }) {
  const path = usePathname();
  const count = useCartCount();
  const whatsapp = catalog.settings.whatsapp;
  const home = en ? "/en" : "/";
  const listing = path.startsWith("/products") || path.startsWith("/categories");
  return (
    <nav className="phone-tabs" aria-label={en ? "Quick navigation" : "تنقل سريع"}>
      <Link href={home} aria-current={path === home ? "page" : undefined}>
        <House size={22} aria-hidden="true" /> {en ? "Home" : "الرئيسية"}
      </Link>
      <Link href="/products" aria-current={listing ? "page" : undefined}>
        <LayoutGrid size={22} aria-hidden="true" /> {en ? "Products" : "المطبوعات"}
      </Link>
      {whatsapp && (
        <WhatsAppLeadLink className="phone-tab-whatsapp" href={whatsappUrl(whatsapp, greeting(en))}
          lead={{ origin: "floating" }}>
          <WhatsAppIcon size={24} /> {en ? "WhatsApp" : "واتساب"}
        </WhatsAppLeadLink>
      )}
      {catalog.cartOpen && (
        <Link href="/cart" aria-current={path === "/cart" ? "page" : undefined}>
          <span className="phone-tab-icon">
            <ShoppingBag size={22} aria-hidden="true" />
            {count > 0 && <b aria-hidden="true">{count}</b>}
          </span>{" "}
          {en ? "Cart" : "السلة"}
          {count > 0 && <span className="sr-only">{en ? `, ${count} items` : `، ${count} بند`}</span>}
        </Link>
      )}
      {catalog.requestsOpen && (
        <Link href="/quote" aria-current={path === "/quote" ? "page" : undefined}>
          <PenTool size={22} aria-hidden="true" /> {en ? "Quote" : "عرض سعر"}
        </Link>
      )}
    </nav>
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
  const count = useCartCount();
  const onProductPage = usePathname().startsWith("/products/");
  const [compact, setCompact] = useState(false);
  const menu = useRef<HTMLButtonElement>(null);
  const navigation = useRef<HTMLElement>(null);
  const categories = visibleCategoryList(catalog);
  useEffect(() => {
    if (open) navigation.current?.querySelector("a")?.focus();
  }, [open]);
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
        <div className="announcement" role="region" aria-label={en ? "Notice" : "تنبيه"}>{en ? "Demo with unapproved data and prices. Do not use real details." : "نسخة تجريبية ببيانات وأسعار غير معتمدة. لا تستخدم بيانات حقيقية."}</div>
      )}
      {en && !catalog.demo && (
        <div className="announcement" lang="en" dir="ltr" role="region" aria-label="Language note">
          English guide pages — ordering is completed in Arabic on WhatsApp.
        </div>
      )}
      {!en && catalog.settings.banner && (
        <div className="announcement" role="region" aria-label="إعلان">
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
            <a href="/track">{en ? "Track" : "تتبّع طلبك"}</a>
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
              <WhatsAppLeadLink
                className="header-whatsapp"
                href={whatsappUrl(whatsapp, greeting(en))}
                label={en ? "Contact us on WhatsApp" : "تواصل معنا عبر واتساب"}
                lead={{ origin: "contact" }}
              >
                <WhatsAppIcon size={20} />
                <span>{en ? "WhatsApp" : "واتساب"}</span>
              </WhatsAppLeadLink>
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
            out of keyboard focus and the accessibility tree too. The open
            phone menu lies on top of the strip, so the same applies. */}
        {!en && <div className={activeCategory && !onProductPage ? "category-strip on-listing" : "category-strip"} inert={stripHidden || open} aria-hidden={stripHidden || open || undefined}>
          <div className="container">
            <nav aria-label={en ? "Print categories (Arabic)" : "أقسام المطبوعات"}>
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
          <p>{en ? "Print everything from one place — choose, see the price, and confirm on WhatsApp. Ordering is completed in Arabic." : (catalog.settings.home?.footer ?? FOOTER_LINE)}</p>
          <SocialLinks en={en} />
          {otherSocialPage(catalog.settings.home?.social) && <a href={catalog.settings.home!.social}>{en ? "Follow us ↖" : "تابعنا ↖"}</a>}
        </div>
        <nav className="footer-categories" aria-label={en ? "Categories (Arabic)" : "التصنيفات"}>
          <h3>{en ? "Print products (Arabic)" : "المطبوعات"}</h3>
          {categories.map((category) => (
            <Link key={category.id} href={categoryPath(category.id)} lang="ar">{category.name}</Link>
          ))}
        </nav>
        <nav aria-label={en ? "Help" : "مساعدة"}>
          <h3>{en ? "Help" : "خلّينا نساعدك"}</h3>
          <Link href={en ? "/en/guide" : "/guide"}>{en ? "Guide & prepare artwork" : "إزاي تطلب وتجهّز تصميمك؟"}</Link>
          {catalog.requestsOpen && <Link href="/quote">{en ? "Quote" : "اطلب عرض سعر"}</Link>}
          {/* A full page load: nothing that measures stays open beside a private page. */}
          <a href="/track">{en ? "Track" : "تتبّع طلبك"}</a>
          <Link href="/policies">{en ? "Shipping & order policy (Arabic)" : "الشحن وسياسة الطلبات"}</Link>
          <Link href="/about">{en ? "About Matba3ty (Arabic)" : "عن مطبعتي"}</Link>
          <ConsentLink en={en} />
        </nav>
        <div>
          <h3>{en ? "Contact" : "على تواصل"}</h3>
          <StagingMessage channel="whatsapp" />
          <StagingMessage channel="email" />
          {whatsapp && (
            <WhatsAppLeadLink href={whatsappUrl(whatsapp, greeting(en))} lead={{ origin: "contact" }}>
              {en ? "Message us on WhatsApp ↖" : "كلّمنا واتساب ↖"}
            </WhatsAppLeadLink>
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
        <WhatsAppLeadLink
          className="floating-whatsapp"
          href={whatsappUrl(whatsapp, greeting(en))}
          label={en ? "Contact us on WhatsApp" : "تواصل معنا عبر واتساب"}
          lead={{ origin: "floating" }}
        >
          <WhatsAppIcon size={28} />
        </WhatsAppLeadLink>
      )}
      {!hideFloating && <PhoneTabs catalog={catalog} en={en} />}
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

export function RelatedProducts({ items }: { items: CardItem[] }) {
  if (!items.length) return null;
  return (
    <section className="related-products" aria-label="منتجات ذات صلة">
      <h2>ممكن يعجبك كمان</h2>
      <div className="product-grid">
        {items.map((item) => <ProductCard key={item.id} product={item} />)}
      </div>
    </section>
  );
}

/** One picture in the product gallery. */
type Slide = { id: string; label: string; alt: string };

export function ProductPhotos({ product }: { product: Listing }) {
  const own = productGallery(product);
  // Our own illustration joins our own pictures, never the owner's uploads.
  const life = own.length > 0 && own.every((image) => isBundledImage(image.id)) ? lifePhotoOf(product.id) : undefined;
  const images: Slide[] = [...own.map(({ id, label, alt }) => ({ id, label, alt })), ...(life ? [{ id: life.file, label: "في الاستخدام", alt: life.alt }] : [])];
  const [active, setActive] = useState(0);
  const [before, setBefore] = useState<number | null>(null);
  const [zoomed, setZoomed] = useState(false);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const thumbs = useRef<HTMLDivElement>(null);
  // The chosen thumbnail comes into its row; the page itself never moves.
  useEffect(() => {
    const row = thumbs.current, chosen = row?.children[active];
    if (!row || !chosen) return;
    const [a, b] = [row.getBoundingClientRect(), chosen.getBoundingClientRect()];
    if (b.left < a.left) row.scrollBy({ left: b.left - a.left - 8 });
    else if (b.right > a.right) row.scrollBy({ left: b.right - a.right + 8 });
  }, [active]);
  const current = images[Math.min(active, images.length - 1)];
  const show = (index: number) => {
    if (index === active) return;
    // Zoom and pause belong to one picture and leave with it, so the keyboard
    // stays on the gallery instead of falling out of it.
    if (stage.current?.contains(document.activeElement) && !document.activeElement?.closest(".gallery-arrow")) stage.current.focus({ preventScroll: true });
    setZoomed(false);
    setBefore(active);
    setActive(index);
  };
  const move = (step: number) => show((active + step + images.length) % images.length);
  const under = before === null ? undefined : images[before];
  const focusOf = (slide: Slide) => slide === images[0] ? product.imageFocus : undefined;
  if (!current) return <Artwork kind={product.artwork} color={product.color} alt={product.name} />;
  return (
    <div className="product-photos">
      <div
        ref={stage}
        className={`gallery-main${zoomed ? " gallery-zoomed" : ""}`}
        role="group"
        aria-label={`صور ${product.name}`}
        tabIndex={images.length > 1 ? 0 : undefined}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft") move(1);
          if (event.key === "ArrowRight") move(-1);
        }}
        onTouchStart={(event) => { touch.current = { x: event.touches[0].clientX, y: event.touches[0].clientY }; }}
        onTouchEnd={(event) => {
          if (!touch.current || images.length < 2) return;
          const dx = event.changedTouches[0].clientX - touch.current.x, dy = event.changedTouches[0].clientY - touch.current.y;
          touch.current = null;
          // A finger scrolling the page is not asking for another picture.
          if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) move(dx < 0 ? 1 : -1);
        }}
      >
        {/* The picture before stays under the new one until that is there. */}
        {under && (
          <div className="gallery-under" aria-hidden="true"><Artwork size="main" eager image={under.id} focus={focusOf(under)} /></div>
        )}
        <Artwork key={current.id} size="main" priority fade={before !== null} alt={current.alt} kind={product.artwork}
          color={under ? "transparent" : product.color} image={current.id} focus={focusOf(current)} />
        {images.length > 1 && (
          <>
            <button type="button" className="gallery-arrow gallery-prev" aria-label="الصورة اللي قبلها" onClick={() => move(-1)}><ChevronRight aria-hidden="true" /></button>
            <button type="button" className="gallery-arrow gallery-next" aria-label="الصورة اللي بعدها" onClick={() => move(1)}><ChevronLeft aria-hidden="true" /></button>
            <span className="gallery-counter" aria-live="polite"><bdi>{active + 1} / {images.length}</bdi><span className="sr-only"> · {current.label}</span></span>
          </>
        )}
        <button type="button" className="gallery-zoom" aria-pressed={zoomed}
          aria-label={zoomed ? "تصغير الصورة" : "تكبير الصورة"}
          onClick={() => setZoomed((value) => !value)}>
          {zoomed ? <ZoomOut size={20} aria-hidden="true" /> : <ZoomIn size={20} aria-hidden="true" />}
        </button>
      </div>
      {images.length > 1 && (
        <div className="gallery" ref={thumbs}>
          {images.map((image, index) => (
            <button type="button" key={image.id} aria-pressed={index === active}
              aria-label={image.label}
              onClick={() => show(index)}>
              <Artwork size="thumb" image={image.id} kind={product.artwork} alt={image.label} focus={focusOf(image)} />
            </button>
          ))}
        </div>
      )}
      <p className="gallery-disclosure">الصور للتوضيح، والمنتج النهائي حسب اختياراتك وتصميمك.</p>
    </div>
  );
}

/** The product's clip, in its own place under the pictures and never among
 * them (owner, 24 and 30 December 2026). In the page it follows the choices, so
 * the keyboard meets things in the order a phone shows them. */
export function ProductMotion({ product }: { product: Listing }) {
  const clip = resolveRotation(product) ?? resolveProductVideo(product);
  if (!clip) return null;
  return (
    <section className="product-motion" aria-label={`فيديو ${product.name}`}>
      <h2>شوفه من كل ناحية</h2>
      <ProductVideo video={clip} productName={product.name} />
      <p>فيديو توضيحي، والمنتج النهائي حسب اختياراتك وتصميمك.</p>
    </section>
  );
}

/* ---------- Home ---------- */
function HeroVisual({ pieces, image }: { pieces: CardItem[]; image?: string }) {
  return (
    <div className="hero-visual" aria-hidden="true">
      {image ? (
        <div className="hero-piece hero-piece-1" style={{ width: "88%" }}>
          <Artwork priority hero image={image} alt="" />
        </div>
      ) : (
        pieces.map((piece, index) => (
          <div key={piece.id} className={`hero-piece hero-piece-${index + 1}`}>
            <Artwork priority={index === 0} eager kind={piece.artwork} image={piece.image} alt="" />
          </div>
        ))
      )}
    </div>
  );
}


type HomeSection = HomeContent["order"][number];
const DEFAULT_ORDER: HomeSection[] = ["hero", "categories", "featured", "promo", "steps", "faq"];
/** The second half of the headline takes the highlight colour. */
function Headline({ text }: { text: string }) {
  const [, first, second] = text.match(/^(.*?[.!؟،])\s+(\S.*)$/) ?? text.match(/^(.+?)\s+((?:بدون|من غير) .+)$/) ?? [];
  return second ? <>{first} <em>{second}</em></> : <>{text}</>;
}

const SECTOR_ICONS: Record<string, typeof Building2> = {
  companies: Building2, restaurants: UtensilsCrossed, medical: Stethoscope,
  "promotional-sector": Gift, advertising: Megaphone, exhibitions: Presentation, "design-sector": PenTool,
};

/** Home page. The dashboard decides which of its six sections appear and in
 * what order; "shop by business", design help and the closing message are
 * fixed because they have no dashboard text of their own. */
function HomeSections({ catalog, content, slice }: {
  catalog: PublicCatalog;
  content?: HomeContent;
  slice: HomeSlice;
}) {
  const all = visibleCategoryList(catalog);
  const chosen = (content?.categories ?? []).flatMap((id) => all.find((c) => c.id === id) ?? []);
  const offers = all.filter((c) => c.id === OFFERS_CATEGORY);
  // Offers come first even beside a hand-picked list.
  const categories = chosen.length ? [...offers, ...chosen.filter((c) => c.id !== OFFERS_CATEGORY)] : all;
  const whatsapp = catalog.settings.whatsapp;
  const safe = (href: string) =>
    (!catalog.requestsOpen && isQuotePath(href)) ||
    (href.startsWith("/products/") && !slice.slugs.some((slug) => href === `/products/${slug}`))
      ? "/products"
      : href === "/#products" ? "/products" : href;
  const { headline, lead } = homeCopy(content?.headline || catalog.settings.headline, content?.description || catalog.settings.description);
  const { cards, flyers } = slice.anchors;
  const [onStage, setOnStage] = useState(0);
  const staged = content?.heroImage ? undefined : slice.stage[Math.min(onStage, slice.stage.length - 1)];
  const showsPrices = !!cards || !!flyers || slice.featured.some((product) => product.price);
  const faq = visibleHomeFaq(content?.faq, slice.anchors, catalog.settings.paymentNote);
  const designCategory = all.find((c) => c.id === "design-services");
  const sectorCards = (content?.sectors ?? homeSectors(slice.sectorCounts)).flatMap((id) => {
    const sector = sectors.find((item) => item.id === id);
    const count = slice.sectorCounts[id] ?? 0;
    return sector && count ? [{ ...sector, count }] : [];
  });
  const visible = (name: HomeSection) =>
    content ? !content.hidden.includes(name) : name !== "promo" && name !== "steps";
  const order = content?.order ?? DEFAULT_ORDER;

  const sectionViews: Record<HomeSection, () => React.ReactNode> = {
    hero: () => (
      <>
        <div className="hero-band">
          <section className="container hero" aria-label="البداية">
            <div className="hero-copy">
              <h1><Headline text={headline} /></h1>
              <p>{lead}</p>
              <div className="hero-actions">
                <Link href={content ? safe(content.link) : "/products"} className="button">
                  {content?.button || "اتفرج على المطبوعات"} <ChevronLeft size={20} aria-hidden="true" />
                </Link>
                {catalog.requestsOpen ? (
                  <Link href={content?.secondary ? safe(content.secondaryLink) : "/quote"} className="button secondary">
                    {content?.secondary || "اطلب عرض سعر"}
                  </Link>
                ) : whatsapp && (
                  <WhatsAppLeadLink className="button secondary" lead={{ origin: "home" }}
                    href={whatsappUrl(whatsapp, "أهلًا مطبعتي، عايز أطلب مطبوعات.")}>
                    <WhatsAppIcon size={20} /> كلمنا على واتساب
                  </WhatsAppLeadLink>
                )}
              </div>
              {staged ? (
                // One product turns beside this line, so it says that product's price.
                <p className="hero-price-anchor">
                  {staged.name}{" "}
                  {staged.price
                    ? <>من <strong>{staged.price.amount} جنيه</strong>{staged.price.basis && <> · <bdi>{staged.price.basis}</bdi></>}</>
                    : "سعرها على واتساب"}
                </p>
              ) : (cards || flyers) && (
                <p className="hero-price-anchor">
                  {cards && <>كروت شخصية من <strong>{cards.price} جنيه {forQuantity(cards.quantity)}</strong></>}
                  {cards && flyers && " · "}
                  {flyers && <>فلاير من <strong>{flyers.price} جنيه {forQuantity(flyers.quantity)}</strong></>}
                </p>
              )}
            </div>
            {content?.heroImage
              ? <HeroVisual pieces={slice.heroPieces} image={content.heroImage} />
              : <HeroShowcase pieces={slice.stage} onShow={setOnStage} fallback={<HeroVisual pieces={slice.heroPieces} />} />}
          </section>
        </div>
        <div className="trust-strip">
          <InTurn className="container trust-strip-list" label="إزاي تطلب">
            <li><b aria-hidden="true">1</b> <span>اختار <small>اختيارات مفهومة من غير قاموس مطابع</small></span></li>
            <li><b aria-hidden="true">2</b> <span>{showsPrices ? <>شوف السعر <small>باين قبل ما تكلّمنا</small></> : <>اطلب السعر <small>بنبعتهولك قبل التنفيذ</small></>}</span></li>
            <li><b aria-hidden="true">3</b> <span>أكّد على واتساب <small>بنراجع ملفك، ومش بنطبع غير لما تعتمد</small></span></li>
          </InTurn>
        </div>
      </>
    ),
    categories: () => (
      <section className="home-section container" id="categories" aria-label="تصنيفات المطبوعات">
        <div className="section-head">
          <h2>{content?.categoryTitle || "اتصفح حسب التصنيف"}</h2>
          <Link className="text-link" href="/products">الكل ({slice.total}) <ChevronLeft size={18} aria-hidden="true" /></Link>
        </div>
        <nav className="category-cards" aria-label="تصنيفات المطبوعات">
          {categories.map((category) => {
            const count = slice.categoryCounts[category.id] ?? 0;
            const cover = slice.categoryCovers[category.id];
            return (
              <Link key={category.id} href={categoryPath(category.id)} className="category-card">
                {cover && <Artwork size="cover" kind={cover.artwork} color={cover.color} image={cover.image} focus={cover.imageFocus} alt="" />}
                <strong>{category.name}</strong>
                <span className="count">{(category.id === OFFERS_CATEGORY ? offersCount : productsCount)(count)}</span>
              </Link>
            );
          })}
        </nav>
      </section>
    ),
    featured: () => (
      <>
        <section className="home-section container" id="products" aria-label="منتجات مختارة">
          <div className="section-head">
            <div>
              <h2>{content?.featuredTitle || "منتجات مختارة"}</h2>
            </div>
            <Link className="text-link" href="/products">شوف كل المطبوعات <ChevronLeft size={18} aria-hidden="true" /></Link>
          </div>
          <div className="product-grid">
            {slice.featured.map((product) => <ProductCard key={product.id} product={product} />)}
          </div>
        </section>
        {sectorCards.length > 0 && (
          <section className="home-section container" aria-label="بتطبع لمين">
            <div className="section-head">
              <div>
                <h2>{content?.sectorsTitle || SECTORS_TITLE}</h2>
              </div>
            </div>
            <div className="sector-cards">
              {sectorCards.map((sector) => {
                const Icon = SECTOR_ICONS[sector.id] ?? Palette;
                return (
                  <Link key={sector.id} href={`/products?sector=${sector.id}`} className="sector-card">
                    <Icon size={26} strokeWidth={1.75} aria-hidden="true" />
                    <span><strong>{sector.name}</strong><small>{productsCount(sector.count)}</small></span>
                  </Link>
                );
              })}
            </div>
          </section>
        )}
      </>
    ),
    promo: () => content?.promoTitle ? (
      <section className="home-section container" aria-label="عرض خاص">
        <Link href={safe(content.promoLink)} className="help-band">
          {content.promoImage && (
            <span className="promo-picture"><Artwork image={content.promoImage} alt="" /></span>
          )}
          <span>
            <strong className="band-title">{content.promoTitle}</strong>
            {content.promoText && <span className="band-text">{content.promoText}</span>}
          </span>
          <span className="button">شوف التفاصيل</span>
        </Link>
      </section>
    ) : null,
    steps: () => content?.steps.length ? (
      <section className="home-section container" aria-label="خطوات الطلب">
        <div className="section-head"><h2>{content.stepsTitle || "إزاي تطلب؟"}</h2></div>
        <InTurn className="steps">
          {content.steps.map((step, index) => (
            <li key={index}><b aria-hidden="true">{index + 1}</b><p>{step}</p></li>
          ))}
        </InTurn>
      </section>
    ) : null,
    faq: () => (
      <section className="home-section container" aria-label="أسئلة شائعة">
        <div className="section-head">
          <h2>{content?.faqTitle || "أسئلة شائعة"}</h2>
          <Link className="text-link" href="/policies">الشحن وسياسة الطلبات <ChevronLeft size={18} aria-hidden="true" /></Link>
        </div>
        <div className="faq-list">
          {faq.map((item, index) => (
            <details key={index}>
              <summary>{item.question}</summary>
              <p className="muted">{item.answer}</p>
            </details>
          ))}
        </div>
      </section>
    ),
  };

  return (
    <>
      {!visible("hero") && <h1 className="sr-only">{SLOGAN}</h1>}
      {order.filter(visible).map((name) => <Fragment key={name}>{sectionViews[name]()}</Fragment>)}

      <section className="home-section container" aria-label="تواصل معانا">
        <div className="help-band">
          <div>
            <h2>مش لاقي طلبك، أو محتاج تصميم؟</h2>
            <p>ابعت لنا على واتساب نوع المطبوعات والكمية، أو الفكرة اللي في دماغك، وهنظبطها معاك.</p>
          </div>
          <div className="row">
            {whatsapp ? (
              <WhatsAppLeadLink className="button whatsapp"
                href={whatsappUrl(whatsapp, "أهلًا مطبعتي، محتاج مساعدة في طلب أو تصميم.")}
                lead={{ origin: "home", notes: "محتاج مساعدة في طلب أو تصميم" }}>
                <WhatsAppIcon size={20} /> كلمنا على واتساب
              </WhatsAppLeadLink>
            ) : (
              <Link className="button" href="/contact">تواصل مع مطبعتي</Link>
            )}
            {designCategory && (
              <Link className="button secondary" href={categoryPath(designCategory.id)}>خدمات التصميم</Link>
            )}
          </div>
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
      slice={homeSlice(catalog, content)}
    />
  );
}

/* ---------- Listing: category / search / sector / all products ---------- */
const STARTER_ICONS: Record<string, typeof Store> = { sweets: CakeSlice, cafe: Coffee, shop: Store };
type StarterLink = PublicCatalog["starters"][number];

/** Three ways in for somebody who does not know what to ask for yet. */
function StarterLinks({ starters }: { starters: StarterLink[] }) {
  if (!starters.length) return null;
  return (
    <nav className="starters" aria-labelledby="starters-title">
      <h2 id="starters-title">إنت بتبدأ إيه؟</h2>
      <ul>
        {starters.map((item) => {
          const Icon = Object.hasOwn(STARTER_ICONS, item.id) ? STARTER_ICONS[item.id] : Store;
          return (
            <li key={item.id}>
              <Link href={starterPath(item.id)}><Icon size={24} aria-hidden="true" /><strong>{item.name}</strong><small>{item.note}</small></Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** One of those ways opened: a short list in the order it is needed. */
function StarterView({ starter, tips, advice, whatsapp }: { starter: StarterList; tips?: ReactNode; advice?: ReactNode; whatsapp: string }) {
  const told = useRef(false);
  useEffect(() => {
    if (told.current) return;
    told.current = true;
    track("view_list", {
      listName: `start-${starter.id}`,
      items: [...starter.first, ...starter.later].map((item) => ({ id: item.id, name: item.name, category: item.categoryId })),
    });
  }, [starter]);
  return (
    <>
      <div className="container listing-head">
        <nav className="breadcrumb" aria-label="مسار التنقل" style={{ paddingTop: 0 }}>
          <Link href="/">الرئيسية</Link> <span aria-hidden="true">/</span>{" "}
          <Link href="/products">المطبوعات</Link> <span aria-hidden="true">/</span> <span aria-current="page">{starter.name}</span>
        </nav>
        <h1 className="page-title">{starter.name}</h1>
        <p className="lead">{starter.note}</p>
      </div>
      <div className="container">
        {tips}
        {([["محتاجه الأول", starter.first], ["ممكن يستنى", starter.later]] as const).map(([title, items], group) => items.length > 0 && (
          <section key={title} className="starter-group">
            <h2>{title}</h2>
            <div className="product-grid">
              {items.map((product, index) => <ProductCard key={product.id} product={product} eager={!group && index < 2} />)}
            </div>
          </section>
        ))}
        <p className="starter-more">
          <Link href="/products" className="button secondary">شوف كل المطبوعات</Link>
          {whatsapp && (
            <WhatsAppLeadLink className="button whatsapp" href={whatsappUrl(whatsapp, `أهلًا مطبعتي، ببدأ ${starter.name} ومحتاج أعرف أطبع إيه الأول.`)}
              lead={{ origin: "home", notes: `إنت بتبدأ إيه؟ ${starter.name}` }}>
              <WhatsAppIcon size={20} /> اسألنا على واتساب
            </WhatsAppLeadLink>
          )}
        </p>
        {advice}
      </div>
    </>
  );
}

function Listing({
  catalog, category, query, sector, initial, tips, advice, starters = [],
}: {
  catalog: PublicCatalog;
  category?: string;
  query: string;
  sector?: string;
  /** First card page, sliced on the server (I-1). */
  initial: ListingPage;
  /** How to choose, rendered on the server above or under the products. */
  tips?: ReactNode;
  advice?: ReactNode;
  starters?: StarterLink[];
}) {
  const [mode, setMode] = useState<ListingMode>("all");
  const [sort, setSort] = useState<ListingSort>("default");
  const [sectorId, setSectorId] = useState(sector ?? "");
  const [days, setDays] = useState("");
  const [quantity, setQuantity] = useState<ListingQuantity>("all");
  const [items, setItems] = useState<CardItem[]>(initial.items);
  const [total, setTotal] = useState(initial.total);
  const [timed, setTimed] = useState(initial.timed);
  const [suggestions, setSuggestions] = useState(initial.suggestions ?? []);
  const [bundle, setBundle] = useState(initial.bundle);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<"list" | "more">();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const requestSeq = useRef(0);
  const categories = visibleCategoryList(catalog);
  const activeCategory = categories.find((c) => c.id === category);
  const activeSector = sectors.find((s) => s.id === sectorId);
  const sectorPhoto = activeSector && !query && !category ? sectorPhotos[activeSector.id] : undefined;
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
    setFailed(undefined);
    try {
      const params = listingQueryParams({ ...filters, offset });
      const response = await fetch(`/api/v1/listing?${params}`);
      if (!response.ok) throw new Error("listing");
      const page = (await response.json()) as ListingPage;
      if (requestSeq.current !== seq) return;
      setTotal(page.total);
      setTimed(page.timed);
      setSuggestions(page.suggestions ?? []);
      if (!append) setBundle(page.bundle);
      setItems((previous) => (append ? [...previous, ...page.items] : page.items));
    } catch {
      if (requestSeq.current === seq) setFailed(append ? "more" : "list");
    } finally {
      if (requestSeq.current === seq) setBusy(false);
    }
  }
  const told = useRef(false);
  useEffect(() => {
    if (told.current) return;
    told.current = true;
    if (query) track("search", { term: query }, { once: query });
    if (initial.items.length) track("view_list", {
      listName: query ? "search" : category ?? sector ?? "all",
      items: initial.items.slice(0, 10).map((item) => ({ id: item.id, name: item.name, category: item.categoryId })),
    });
  }, [category, initial, query, sector]);
  // Filters live in the address too, so going back from a product or sharing
  // the page keeps the same list.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const saved = new URLSearchParams(window.location.search);
      const pick = <T extends string>(name: string, allowed: readonly T[], set: (value: T) => void) => {
        const value = allowed.find((item) => item === saved.get(name));
        if (value) set(value);
      };
      pick("mode", ["detailed", "quote"] as const, setMode);
      pick("sort", ["price-asc", "price-desc", "name", "minimum"] as const, setSort);
      pick("days", ["2", "3", "7"] as const, setDays);
      pick("quantity", ["small", "large"] as const, setQuantity);
      const savedSector = sectors.find((item) => item.id === saved.get("sector"));
      if (savedSector) setSectorId(savedSector.id);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  // Filter/sort changes refetch from the server, which searches the full
  // catalog; the first render already carries the server-sliced page.
  const filterKey = [mode, sort, sectorId, days, quantity].join("|");
  const shownFilters = useRef(filterKey);
  const firstTitle = useRef("");
  useEffect(() => {
    firstTitle.current ||= document.title;
    // Writing the address while a product is opening would cancel that press,
    // so nothing happens until a filter really changes.
    if (shownFilters.current === filterKey) return;
    shownFilters.current = filterKey;
    const address = new URL(window.location.href);
    for (const [name, value, unset] of [
      ["mode", mode, "all"], ["sort", sort, "default"], ["days", days, ""],
      ["quantity", quantity, "all"], ["sector", sectorId, ""],
    ]) {
      if (value === unset) address.searchParams.delete(name);
      else address.searchParams.set(name, value);
    }
    window.history.replaceState(null, "", address);
    // The tab was named after the first list.
    document.title = sectorId === (sector ?? "") ? firstTitle.current
      : `${sectors.find((item) => item.id === sectorId)?.name ?? "كل المطبوعات"} | مطبعتي`;
    void load(0, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey]);
  const title = query
    ? <>نتائج البحث عن «<bdi>{query}</bdi>»</>
    : activeSector ? activeSector.name
    : activeCategory ? activeCategory.name
    : "كل المطبوعات";
  const lead = activeSector?.description || activeCategory?.description ||
    (query ? "لو ملقيتش اللي بتدور عليه، جرّب كلمة أقصر أو كلمنا واتساب وهنساعدك."
      : category === OFFERS_CATEGORY ? "كل عرض فيه كذا منتج مع بعض بسعر واحد. افتحه وشوف جواه إيه."
      : "اختار منتج عشان تشوف اختياراته وسعره، أو اطلب عرض سعر لشغل خاص.");
  const whatsapp = catalog.settings.whatsapp;
  const filtered = mode !== "all" || sort !== "default" || sectorId !== (sector ?? "") || days !== "" || quantity !== "all";
  return (
    <>
      <div className="container listing-head">
        <nav className="breadcrumb" aria-label="مسار التنقل" style={{ paddingTop: 0 }}>
          <Link href="/">الرئيسية</Link> <span aria-hidden="true">/</span>{" "}
          {activeCategory || activeSector || query
            ? <><Link href="/products">المطبوعات</Link> <span aria-hidden="true">/</span> <span aria-current="page">{query ? "البحث" : activeSector?.name ?? activeCategory?.name}</span></>
            : <span aria-current="page">كل المطبوعات</span>}
        </nav>
        <div className={sectorPhoto ? "sector-head" : undefined}>
          <div>
            <h1 className="page-title">{title}</h1>
            <p className="lead">{lead}</p>
          </div>
          {sectorPhoto && (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={sectorPhoto.file} {...imageSources(sectorPhoto.file)} sizes="(min-width: 900px) 320px, (max-width: 480px) 340px, calc(100vw - 32px)" alt={sectorPhoto.alt} width={640} height={480} fetchPriority="high" />
          )}
        </div>
      </div>
      <div className="container">
        {!query && !category && !sectorId && <StarterLinks starters={starters} />}
        {!query && sectorId === (sector ?? "") && tips}
        {bundle && !query && <SectorBundle key={bundle.name} bundle={bundle} />}
        <div className="listing-tools">
          <p className="result-count" role="status">
            {busy ? "جاري التحميل…" : (category === OFFERS_CATEGORY ? offersCount : productsCount)(total)}
          </p>
          <button type="button" className="button secondary filters-toggle" aria-expanded={filtersOpen}
            aria-controls="listing-filters" onClick={() => setFiltersOpen(!filtersOpen)}>
            <SlidersHorizontal size={18} aria-hidden="true" />{" "}
            {filtersOpen ? "إخفاء التصفية" : filtered ? "تصفية وترتيب (مفعّلة)" : "تصفية وترتيب"}
          </button>
          <div className={filtersOpen ? "filters open" : "filters"} id="listing-filters">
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
            {/* Two or three written times are not worth a filter. */}
            {(timed > 3 || days !== "") && <label>
              وقت التنفيذ
              <select aria-label="تصفية حسب وقت التنفيذ" value={days}
                onChange={(e) => setDays(e.target.value)}>
                <option value="">كل الأوقات</option>
                <option value="2">يومين أو أقل</option>
                <option value="3">3 أيام أو أقل</option>
                <option value="7">أسبوع أو أقل</option>
              </select>
            </label>}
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
        {failed === "list" && (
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
        {failed !== "list" && items.length ? (
          <>
            <h2 className="sr-only">المنتجات</h2>
            <div className="product-grid" aria-busy={busy}>
              {items.map((product, index) => (
                <ProductCard key={product.id} product={product}
                  query={query} eager={!sectorPhoto && index < 4} />
              ))}
            </div>
            {failed === "more" && (
              <p className="error" role="alert" style={{ textAlign: "center", paddingTop: 24 }}>باقي المنتجات محمّلتش. اتأكد من النت ودوس تاني.</p>
            )}
            {total > items.length && (
              <p className="show-more">
                <button type="button" className="button secondary" disabled={busy}
                  onClick={() => void load(items.length, true)}>
                  {busy ? "جاري التحميل…" : `اعرض منتجات أكتر (${total - items.length} فاضل)`}
                </button>
              </p>
            )}
          </>
        ) : failed !== "list" && !busy ? (
          <>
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
                <WhatsAppLeadLink className="button whatsapp"
                  href={whatsappUrl(whatsapp, query ? `أهلًا مطبعتي، بدور على «${query}» ومش لاقيه في الموقع.` : "أهلًا مطبعتي، محتاج مساعدة في اختيار مطبوعات.")}
                  lead={{ origin: "home", notes: query ? `بحث بلا نتائج: ${query}` : "قائمة فاضية" }}>
                  <WhatsAppIcon size={20} /> اسألنا على واتساب
                </WhatsAppLeadLink>
              )}
            </div>
          </div>
          {!!suggestions.length && (
            <>
              <nav className="suggest-categories" aria-label="تصنيفات المطبوعات">
                {categories.map((item) => <Link key={item.id} href={categoryPath(item.id)}>{item.name}</Link>)}
              </nav>
              <h2 className="suggest-title">منتجات ممكن تفيدك</h2>
              <div className="product-grid">
                {suggestions.map((product) => <ProductCard key={product.id} product={product} />)}
              </div>
            </>
          )}
          </>
        ) : null}
        {/* Written for this exact list, so another filter takes it away. */}
        {!query && sectorId === (sector ?? "") && advice}
      </div>
    </>
  );
}

export function Home({
  catalog, category, query, sector, allProducts = false, slice, initial, tips, advice, starters, starter,
}: {
  /** Shell catalog on home/listing pages (see lib/listing shellCatalog). */
  catalog: PublicCatalog;
  category?: string;
  query: string;
  sector?: string;
  allProducts?: boolean;
  slice?: HomeSlice;
  initial?: ListingPage;
  tips?: ReactNode;
  advice?: ReactNode;
  /** The ways in, shown above the whole catalogue. */
  starters?: StarterLink[];
  /** The one that is open. */
  starter?: StarterList;
}) {
  const listing = Boolean(category || query || sector || allProducts);
  return (
    <>
      <Header catalog={catalog} query={query} activeCategory={category ?? (allProducts ? "all" : undefined)} />
      <main id="main">
        {listing ? (
          <div style={{ paddingBottom: 72 }}>
            {starter ? <StarterView starter={starter} tips={tips} advice={advice} whatsapp={catalog.settings.whatsapp} /> : <Listing
              catalog={catalog}
              category={category}
              query={query}
              sector={sector}
              initial={initial ?? { items: [], total: 0, timed: 0 }}
              tips={tips}
              advice={advice}
              starters={starters}
            />}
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
