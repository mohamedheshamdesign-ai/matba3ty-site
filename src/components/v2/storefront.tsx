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
  catalogFilter, description, isQuotePath, minimumQuantity, printIndex,
  saleModeLabel, matchesSaleMode, searchQuantity, startingPriceInfo,
  type Listing,
} from "@/lib/discovery";
import { categoryPath, sectors } from "@/lib/categories";
import { imagePath, productGallery } from "@/lib/product-image";
import { turnaroundFor, turnaroundLabel } from "@/lib/turnaround";
import { egp } from "@/lib/client";
import { recordWhatsAppClick } from "@/lib/record-whatsapp";
import { storedAttributionRef, withAttributionRef } from "@/lib/attribution";
import { saleModeOf } from "../options";
import { readCart } from "./cart";
import { StagingMessage } from "../staging-message";

// Matba3ty storefront v2 (from scratch, 2026-12-20): same routes, same
// PublicCatalog contract, same WhatsApp recording at every entry point.
// One primary action per page, no dead ends, honest preliminary prices.

type SearchItems = ReturnType<typeof printIndex>;
type Item = SearchItems[number];

export function WhatsAppIcon({ size = 22 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true" focusable="false">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
    </svg>
  );
}

const instantOf = (item: { instant: boolean }) =>
  item.instant && saleModeOf(item) !== "quote";

function productPath(item: Item, query = "") {
  const quantity = instantOf(item) && searchQuantity(query, item);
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
    </div>
  );
}

/** Keep numeric ranges (2–3) reading left-to-right inside Arabic text. */
export function isolateRanges(text: string): string {
  return text.replace(/(\d+)–(\d+)/g, "\u2066$1–$2\u2069");
}

function coverAlt(product: Listing) {
  return "imageAlt" in product && typeof product.imageAlt === "string"
    ? product.imageAlt.trim()
    : "";
}

/** The one product card used everywhere: image + badge, name, one useful
 * description line, honest price block, preliminary turnaround. The whole
 * card opens the product; the link is named by the product name only. */
export function ProductCard({
  product, catalog, query = "", eager = false,
}: {
  product: Item;
  catalog: PublicCatalog;
  query?: string;
  eager?: boolean;
}) {
  const info = startingPriceInfo(product);
  const priceId = useId();
  const searched = instantOf(product) ? searchQuantity(query, product) : undefined;
  const category = catalog.categories.find((c) => c.id === product.categoryId);
  const turnaround = turnaroundFor(product, category);
  const desc = product.shortDescription?.trim() || description(product, catalog);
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
        {desc && <p className="card-desc">{desc}</p>}
        <p className="starting-price" id={priceId}>
          {info ? (
            <>
              <span className="from">{quote ? "يبدأ من " : "ابتداءً من "}</span>
              <strong><bdi>{egp(info.price)}</bdi></strong>{" "}
              <span className="basis">
                {searched ? <><bdi>{searched}</bdi> قطعة</> : shortBasis(info.basis)}
                {info.perPiece ? <> · <bdi>{egp(info.perPiece)}</bdi> للقطعة</> : null}
              </span>
              {!catalog.settings.pricesVerified && (
                <small className="preliminary-note">سعر مبدئي يُأكد على واتساب</small>
              )}
            </>
          ) : quote ? (
            <span className="basis">السعر حسب المقاس والخامة والكمية — يُأكد على واتساب</span>
          ) : (
            <span className="basis">السعر لسه بيتظبط — اسألنا على واتساب</span>
          )}
        </p>
        <p className="card-turnaround">
          <Clock3 size={16} aria-hidden="true" />
          {isolateRanges(turnaroundLabel(turnaround))}
        </p>
      </div>
    </article>
  );
}

function CatalogSearch({
  catalog, query, items,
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
      if (suggestions.length === 5) break;
    }
  }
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
        aria-label="ابحث عن مطبوعات"
        aria-controls={suggestions.length ? id : undefined}
        aria-describedby={`${id}-hint`}
        autoComplete="off"
        placeholder="بتدور على إيه؟ كروت، منيو…"
        maxLength={80}
        onFocus={(event) => setDraft(event.currentTarget.value)}
        onChange={(event) => setDraft(event.currentTarget.value)}
      />
      <button type="submit" aria-label="بحث">
        <Search size={20} aria-hidden="true" />
      </button>
      <span id={`${id}-hint`} className="sr-only" aria-live="polite">
        {suggestions.length > 0 &&
          `اقتراحات البحث: ${suggestions.length}. استخدم السهم لأسفل للتنقل بينها.`}
      </span>
      {draft.trim().length >= 2 && suggestions.length === 0 && (
        <ul id={id} aria-label="اقتراحات البحث" className="search-suggestions">
          <li><span>مفيش اقتراحات — دوس بحث وجرّب كلمة أقصر</span></li>
        </ul>
      )}
      {suggestions.length > 0 && (
        <ul id={id} aria-label="اقتراحات البحث" className="search-suggestions">
          {suggestions.map((item) => (
            <li key={item.id}>
              <Link
                href={productPath(item, draft)}
                onMouseDown={(event) => event.preventDefault()}
              >
                <bdi>{item.name}</bdi>
                <small>{saleModeLabel(item)}</small>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}

export function Header({
  catalog, query = "", searchItems, activeCategory,
}: {
  catalog: PublicCatalog;
  query?: string;
  searchItems?: SearchItems;
  activeCategory?: string;
}) {
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(0);
  const [compact, setCompact] = useState(false);
  const menu = useRef<HTMLButtonElement>(null);
  const navigation = useRef<HTMLElement>(null);
  const all = printIndex(catalog);
  const categories = catalog.categories.filter((c) =>
    all.some((p) => p.categoryId === c.id || p.otherCategories.includes(c.id)),
  );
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
      <a className="skip" href="#main">انتقل للمحتوى</a>
      {catalog.demo && (catalog.settings.home || !catalog.settings.banner) && (
        <div className="announcement">نسخة تجريبية ببيانات وأسعار غير معتمدة. لا تستخدم بيانات حقيقية.</div>
      )}
      {catalog.settings.banner && (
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
          <Link href="/" className="wordmark" aria-label="مطبعتي الرئيسية">
            <Image src="/shop/logo-dark.svg" alt="مطبعتي" width={114} height={47} priority />
          </Link>
          <CatalogSearch catalog={catalog} query={query} items={searchItems} />
          <nav
            ref={navigation}
            id="shop-menu"
            onClick={() => setOpen(false)}
            className={open ? "nav open" : "nav"}
            aria-label="القائمة الرئيسية"
          >
            <span className="nav-group-label">التصنيفات</span>
            {categories.map((category) => (
              <Link key={category.id} href={categoryPath(category.id)} className="nav-category">
                {category.name}
              </Link>
            ))}
            <span className="nav-group-label">مطبعتي</span>
            <Link href="/products">كل المطبوعات</Link>
            {catalog.requestsOpen && <Link href="/quote">اطلب عرض سعر</Link>}
            <Link href="/guide">إزاي تطلب؟</Link>
            <Link href="/track">تتبّع طلبك</Link>
            <Link href="/policies" className="nav-extra">الشحن وسياسة الطلبات</Link>
            <Link href="/contact">تواصل معانا</Link>
            <Link href="/about" className="nav-extra">عن مطبعتي</Link>
          </nav>
          <div className="header-actions">
            {catalog.checkoutOpen && (
              <Link className="bag" href="/cart" aria-label={count > 0 ? `سلة المشتريات، ${count} بند` : "سلة المشتريات"}>
                <ShoppingBag size={21} aria-hidden="true" />
                <span>السلة</span>
                {count > 0 && <b>{count}</b>}
              </Link>
            )}
            {whatsapp && (
              <a
                className="header-whatsapp"
                href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(withAttributionRef("أهلًا مطبعتي، عندي استفسار عن الطباعة.", typeof window !== "undefined" ? storedAttributionRef() : undefined))}`}
                target="_blank" rel="noreferrer"
                aria-label="تواصل معنا عبر واتساب"
                onClick={() => recordWhatsAppClick({ origin: "contact" })}
              >
                <WhatsAppIcon size={20} />
                <span>واتساب</span>
              </a>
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
              {open ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
            </button>
          </div>
        </div>
        {/* When the shrinking header hides the strip, inert takes its links
            out of keyboard focus and the accessibility tree too. */}
        <div className="category-strip" inert={stripHidden} aria-hidden={stripHidden || undefined}>
          <div className="container">
            <nav aria-label="تصنيفات المطبوعات">
              {categories.map((category) => (
                <Link
                  key={category.id}
                  href={categoryPath(category.id)}
                  aria-current={activeCategory === category.id ? "page" : undefined}
                >
                  {category.name}
                </Link>
              ))}
            </nav>
          </div>
        </div>
      </header>
    </>
  );
}

export function Footer({ catalog, locale = "ar", hideFloating = false }: {
  catalog: PublicCatalog;
  locale?: "ar" | "en";
  hideFloating?: boolean;
}) {
  const all = printIndex(catalog);
  const categories = catalog.categories.filter((c) =>
    all.some((p) => p.categoryId === c.id || p.otherCategories.includes(c.id)),
  );
  const whatsapp = catalog.settings.whatsapp;
  return (
    <footer className="footer">
      <div className="container footer-grid">
        <div>
          <Link href="/" className="wordmark" aria-label="مطبعتي الرئيسية">
            <Image src="/shop/logo-white.svg" alt="مطبعتي" width={114} height={47} />
          </Link>
          <p>{catalog.settings.home?.footer ?? "اطبع كل حاجة من مكان واحد — اختار، شوف السعر، واطلب على واتساب."}</p>
          {catalog.settings.home?.social && <a href={catalog.settings.home.social}>تابعنا ↖</a>}
        </div>
        <nav aria-label="التصنيفات">
          <h3>المطبوعات</h3>
          {categories.map((category) => (
            <Link key={category.id} href={categoryPath(category.id)}>{category.name}</Link>
          ))}
        </nav>
        <nav aria-label="مساعدة">
          <h3>خلّينا نساعدك</h3>
          <Link href="/guide">إزاي تطلب وتجهّز تصميمك؟</Link>
          {catalog.requestsOpen && <Link href="/quote">اطلب عرض سعر</Link>}
          <Link href="/track">تتبّع طلبك</Link>
          <Link href="/policies">الشحن وسياسة الطلبات</Link>
          <Link href="/about">عن مطبعتي</Link>
        </nav>
        <div>
          <h3>على تواصل</h3>
          <StagingMessage channel="whatsapp" />
          <StagingMessage channel="email" />
          {whatsapp && (
            <a
              href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(withAttributionRef("أهلًا مطبعتي، عندي استفسار عن الطباعة.", typeof window !== "undefined" ? storedAttributionRef() : undefined))}`}
              target="_blank" rel="noreferrer"
              onClick={() => recordWhatsAppClick({ origin: "contact" })}
            >
              كلّمنا واتساب ↖
            </a>
          )}
          {catalog.settings.email && (
            <a href={`mailto:${catalog.settings.email}`}>{catalog.settings.email}</a>
          )}
          <Link href="/contact">طرق التواصل</Link>
          <Link href="/en" lang="en">English</Link>
          <Link href="/install">تثبيت التطبيق</Link>
          {catalog.settings.address && <p>{catalog.settings.address}</p>}
        </div>
      </div>
      <div className="container copyright">
        <span>© {new Date().getFullYear()} مطبعتي. كل الحقوق محفوظة.</span>
        <span>
          الطلب والتأكيد وطريقة الدفع على واتساب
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
      <Header catalog={catalog} activeCategory={activeCategory} />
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
          <ProductCard key={item.id} product={item} catalog={catalog} />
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
              <Artwork thumbnail image={image.id} kind={product.artwork} />
              <small>{image.label}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- Home: 9 single-purpose sections, no card repetition ---------- */
function HeroVisual({ catalog, image }: { catalog: PublicCatalog; image?: string }) {
  const items = printIndex(catalog);
  const pick = (ids: string[]) => ids.flatMap((id) => items.filter((p) => p.id === id))[0];
  const pieces = [
    pick(["business-cards", "printing-business-cards"]),
    pick(["flyers", "printing-flyers"]),
    pick(["printing-stickers"]),
  ].filter(Boolean);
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
      <span className="hero-visual-chip">سعر مبدئي فوري · طلب على واتساب</span>
    </div>
  );
}

const DEFAULT_FAQ = [
  {
    question: "إزاي أطلب؟",
    answer: "اختار المنتج واختياراتك، شوف السعر، ودوس «اطلب على واتساب». هتوصلك رسالة جاهزة بتفاصيل طلبك، ونأكد معاك السعر النهائي والتنفيذ هناك قبل ما نبدأ.",
  },
  {
    question: "أدفع إزاي؟",
    answer: "مفيش دفع أونلاين ولا دفع عند الاستلام على الموقع. طريقة الدفع وشروطها بتتفق عليها مع خدمة العملاء على واتساب قبل التنفيذ.",
  },
  {
    question: "السعر اللي شايفه نهائي؟",
    answer: "الأسعار الظاهرة مبدئية لحد ما نأكدها معاك على واتساب قبل التنفيذ، ووقت التنفيذ كمان مبدئي وبيتأكد حسب الشغل.",
  },
  {
    question: "معنديش تصميم جاهز، أعمل إيه؟",
    answer: "مش هيعطّلك. اختار «محتاج مساعدة في التصميم» وانت بتطلب، أو اطلب خدمة تصميم من قسم خدمات التصميم، وهنراجع الملف معاك قبل الطباعة.",
  },
  {
    question: "التنفيذ والتوصيل بياخدوا قد إيه؟",
    answer: "وقت التنفيذ المبدئي مكتوب على كل منتج وبيتحسب من اعتماد التصميم. التوصيل وموعد التسليم بيتأكدوا على واتساب حسب المحافظة والطلب.",
  },
];

function HomeSections({ catalog, content }: { catalog: PublicCatalog; content?: HomeContent }) {
  const all = printIndex(catalog);
  const categories = catalog.categories.filter((c) =>
    all.some((p) => p.categoryId === c.id || p.otherCategories.includes(c.id)),
  );
  const whatsapp = catalog.settings.whatsapp;
  const safe = (href: string) =>
    (!catalog.requestsOpen && isQuotePath(href)) ||
    (href.startsWith("/products/") && !all.some((p) => href === `/products/${p.slug}`))
      ? "/products"
      : href === "/#products" ? "/products" : href;
  const headline = content?.headline || (catalog.demo ? "عايز تطبع إيه؟" : catalog.settings.headline || "اطبع كل حاجة من مكان واحد");
  const lead = content?.description || catalog.settings.description ||
    "اختار مطبوعاتك، شوف السعر وانت بتختار، واطلب على واتساب. شغل خاص؟ اطلب عرض سعر وهنأكد معاك كل حاجة قبل التنفيذ.";
  const featuredIds = content?.featured?.length
    ? content.featured
    : ["printing-business-cards", "business-cards", "printing-flyers", "flyers",
       "printing-stickers", "printing-menus", "printing-boxes", "printing-roll-up"];
  const featured: Item[] = [];
  for (const id of featuredIds) {
    const item = all.find((p) => p.id === id && !featured.some((f) => f.id === p.id));
    if (item) featured.push(item);
    if (featured.length >= 8) break;
  }
  if (featured.length < 8) {
    for (const item of all) {
      if (!featured.some((f) => f.id === item.id)) featured.push(item);
      if (featured.length >= 8) break;
    }
  }
  const steps = content && content.steps.length >= 3 ? content.steps.slice(0, 3) : [
    "اختار منتجك واختياراتك بلغة بسيطة، والسعر بيظهر وانت بتختار.",
    "دوس «اطلب على واتساب» — رسالة جاهزة فيها المنتج والكمية والسعر الظاهر.",
    "بنأكد معاك السعر النهائي والتصميم والتنفيذ على واتساب قبل ما نبدأ.",
  ];
  const stepTitles = ["اختار منتجك", "اطلب على واتساب", "أكّد قبل التنفيذ"];
  const faq = content?.faq?.length ? content.faq : DEFAULT_FAQ;
  const designCategory = categories.find((c) => c.id === "design-services");
  const sectorCards = sectors
    .map((sector) => ({
      ...sector,
      items: sector.productIds.flatMap((id) => all.filter((p) => p.id === id)),
    }))
    .filter((sector) => sector.items.length >= 3)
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
            {headline !== "أسرع طباعة بدون تعقيد" && <p className="hero-headline">{headline}</p>}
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
                  <WhatsAppIcon size={20} /> اطلب على واتساب
                </a>
              )}
            </div>
            <p className="hero-note">
              <BadgeCheck size={18} aria-hidden="true" />
              اختار المواصفات وشوف التكلفة المبدئية — والسعر النهائي وطريقة الدفع بيتأكدوا على واتساب قبل التنفيذ.
            </p>
          </div>
          <HeroVisual catalog={catalog} image={content?.heroImage || undefined} />
        </section>
      </div>

      {/* 2 — Trust strip: facts only */}
      <div className="trust-strip">
        <ul className="container trust-strip-list">
          <li><Sparkles size={20} aria-hidden="true" /> اختيارات بسيطة تخلص في دقايق</li>
          <li><BadgeCheck size={20} aria-hidden="true" /> تكلفة مبدئية بتظهر وانت بتختار</li>
          <li><MessageCircle size={20} aria-hidden="true" /> تأكيد سريع على واتساب قبل التنفيذ</li>
          <li><Palette size={20} aria-hidden="true" /> معندكش تصميم؟ نساعدك</li>
        </ul>
      </div>

      {/* 3 — How ordering works, once */}
      <section className="home-section container" aria-label="إزاي الطلب بيتم">
        <div className="section-head">
          <div>
            <h2>{content?.stepsTitle || "إزاي تطلب في 3 خطوات"}</h2>
          </div>
          <Link className="text-link" href="/guide">دليل تجهيز التصميم ↖</Link>
        </div>
        <ol className="steps">
          {steps.map((step, index) => (
            <li key={index}>
              <b aria-hidden="true">{index + 1}</b>
              <h3>{stepTitles[index] ?? `خطوة ${index + 1}`}</h3>
              <p>{step}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* 4 — Categories, compact */}
      <section className="home-section container" id="categories" aria-label="تصنيفات المطبوعات">
        <div className="section-head">
          <div>
            <span className="eyebrow">اتصفح بسرعة</span>
            <h2>{content?.categoryTitle || "اتصفح حسب التصنيف"}</h2>
          </div>
          <Link className="text-link" href="/products">كل المطبوعات ({all.length}) ↖</Link>
        </div>
        <nav className="category-cards">
          {categories.map((category) => {
            const items = all.filter((p) => p.categoryId === category.id);
            const cover = items.find((p) => p.image);
            return (
              <Link key={category.id} href={categoryPath(category.id)} className="category-card"
                aria-label={`${category.name} — ${items.length} منتج`}>
                {cover && <Artwork thumbnail kind={cover.artwork} color={cover.color} image={cover.image} alt="" />}
                <span className="category-card-body">
                  <strong>{category.name}</strong>
                  <span className="count">{items.length} منتج</span>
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
            <ProductCard key={product.id} product={product} catalog={catalog} eager={index < 2} />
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
                  شوف {sector.items.length} منتج <ArrowUpLeft size={18} aria-hidden="true" />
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
  return <HomeSections catalog={catalog} content={content} />;
}

/* ---------- Listing: category / search / sector / all products ---------- */
function Listing({
  catalog, category, query, sector, allProducts,
}: {
  catalog: PublicCatalog;
  category?: string;
  query: string;
  sector?: string;
  allProducts?: boolean;
}) {
  const [mode, setMode] = useState("all");
  const [sort, setSort] = useState("default");
  const [shown, setShown] = useState(24);
  const all = printIndex(catalog);
  const categories = catalog.categories.filter((c) =>
    all.some((p) => p.categoryId === c.id || p.otherCategories.includes(c.id)),
  );
  const activeCategory = categories.find((c) => c.id === category);
  const activeSector = sectors.find((s) => s.id === sector);
  let items = all.filter((item) =>
    (!category || item.categoryId === category || item.otherCategories.includes(category)) &&
    (!activeSector || activeSector.productIds.includes(item.id)) &&
    matchesSaleMode(item, mode),
  );
  items = items.filter(catalogFilter(query));
  if (sort === "name") items = [...items].sort((a, b) => a.name.localeCompare(b.name, "ar"));
  if (sort === "price-asc" || sort === "price-desc") {
    const price = (item: Item) => startingPriceInfo(item)?.price ?? Number.MAX_SAFE_INTEGER;
    items = [...items].sort((a, b) => sort === "price-asc" ? price(a) - price(b) : price(b) - price(a));
  }
  if (sort === "minimum") {
    items = [...items].sort((a, b) =>
      (minimumQuantity(a) ?? Number.MAX_SAFE_INTEGER) - (minimumQuantity(b) ?? Number.MAX_SAFE_INTEGER));
  }
  const title = query
    ? <>نتائج البحث عن «<bdi>{query}</bdi>»</>
    : activeSector ? activeSector.name
    : activeCategory ? activeCategory.name
    : "كل المطبوعات";
  const lead = activeSector?.description || activeCategory?.description ||
    (query ? "لو ملقيتش اللي بتدور عليه، جرّب كلمة أقصر أو كلمنا واتساب وهنساعدك."
      : "اختار منتج عشان تشوف اختياراته وسعره، أو اطلب عرض سعر لشغل خاص.");
  const whatsapp = catalog.settings.whatsapp;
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
            {isolateRanges(turnaroundLabel(turnaroundFor({ categoryId: activeCategory.id }, activeCategory)))}
          </p>
        )}
      </div>
      <div className="container">
        <nav className="chip-row" aria-label="تصنيفات المطبوعات">
          <Link className="chip" href="/products" aria-current={allProducts && !category && !sector ? "page" : undefined}>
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
          <p className="result-count" role="status">{items.length} منتج</p>
          <div className="filters">
            <label>
              طريقة التسعير
              <select aria-label="طريقة عرض السعر" value={mode} onChange={(e) => { setMode(e.target.value); setShown(24); }}>
                <option value="all">كل المنتجات</option>
                <option value="detailed">سعر جاهز حسب اختيارك</option>
                <option value="quote">سعر بعد مراجعة التفاصيل</option>
              </select>
            </label>
            <label>
              الترتيب
              <select aria-label="ترتيب المنتجات" value={sort} onChange={(e) => setSort(e.target.value)}>
                <option value="default">الترتيب المقترح</option>
                <option value="price-asc">السعر من الأقل</option>
                <option value="price-desc">السعر من الأعلى</option>
                <option value="name">حسب الاسم</option>
                <option value="minimum">أقل كمية أولًا</option>
              </select>
            </label>
          </div>
        </div>
        {items.length ? (
          <>
            <div className="product-grid">
              {items.slice(0, shown).map((product, index) => (
                <ProductCard key={product.id} product={product} catalog={catalog}
                  query={query} eager={index === 0} />
              ))}
            </div>
            {items.length > shown && (
              <p className="show-more">
                <button type="button" className="button secondary" onClick={() => setShown((value) => value + 24)}>
                  اعرض منتجات أكتر ({items.length - shown} فاضل)
                </button>
              </p>
            )}
          </>
        ) : (
          <div className="panel stack no-results">
            <h2>{query ? <>ملقيناش «<bdi>{query}</bdi>»</> : "مفيش منتجات هنا دلوقتي"}</h2>
            <p className="muted">جرّب كلمة أقصر أو غيّر التصنيف، أو ابعتلنا اللي محتاجه على واتساب وهنساعدك.</p>
            <div className="row" style={{ justifyContent: "center" }}>
              <Link href="/products" className="button secondary" onClick={() => setMode("all")}>
                شوف كل المطبوعات
              </Link>
              {whatsapp && (
                <a className="button whatsapp" target="_blank" rel="noreferrer"
                  href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(withAttributionRef(query ? `أهلًا مطبعتي، بدور على «${query}» ومش لاقيه في الموقع.` : "أهلًا مطبعتي، محتاج مساعدة في اختيار مطبوعات.", typeof window !== "undefined" ? storedAttributionRef() : undefined))}`}
                  onClick={() => recordWhatsAppClick({ origin: "home", notes: query ? `بحث بلا نتائج: ${query}` : "قائمة فاضية" })}>
                  <WhatsAppIcon size={20} /> اطلب على واتساب وهنساعدك
                </a>
              )}
            </div>
          </div>
        )}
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
  catalog, category, query, categoryPage = false, sector, allProducts = false,
}: {
  catalog: PublicCatalog;
  category?: string;
  query: string;
  categoryPage?: boolean;
  sector?: string;
  allProducts?: boolean;
}) {
  void categoryPage;
  const listing = Boolean(category || query || sector || allProducts);
  return (
    <>
      <Header catalog={catalog} query={query} activeCategory={category ?? (allProducts ? "all" : undefined)} />
      <main id="main">
        {listing ? (
          <div style={{ paddingBottom: 72 }}>
            <Listing catalog={catalog} category={category} query={query} sector={sector} allProducts={allProducts} />
          </div>
        ) : (
          <HomeSections catalog={catalog} content={catalog.settings.home} />
        )}
      </main>
      <Footer catalog={catalog} />
    </>
  );
}
