"use client";
import Link from "next/link";
import Image from "next/image";
import { firstLine, Options } from "./options";
import { ArtworkCheck } from "./artwork-check";
import { useEffect, useRef, useState } from "react";
import {
  description,
  matches,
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
  ChevronRight,
  ClipboardList,
  Calculator,
  FileCheck,
} from "lucide-react";
import type { PublicCatalog } from "@/lib/pricing";
import type { LineInput } from "@/lib/schema";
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
export function readCart(): CartItem[] {
  try {
    const items = JSON.parse(localStorage.getItem("mt_cart") || "[]");
    return Array.isArray(items)
      ? items.filter(
          (i) =>
            i &&
            typeof i.key === "string" &&
            typeof i.productId === "string" &&
            Array.isArray(i.finishingIds),
        )
      : [];
  } catch {
    return [];
  }
}
export function saveCart(items: CartItem[]) {
  localStorage.setItem("mt_cart", JSON.stringify(items));
  window.dispatchEvent(new Event("cart-change"));
}

export function Header({
  catalog,
  query = "",
}: {
  catalog: PublicCatalog;
  query?: string;
}) {
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(0);
  const menu = useRef<HTMLButtonElement>(null);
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
      {catalog.settings.banner && (
        <div className="announcement">{catalog.settings.banner}</div>
      )}
      <header
        className="site-header"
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
              src="/shop/logo.png"
              alt="مطبعتي"
              width={114}
              height={47}
              priority
            />
          </Link>
          <form role="search" action="/#products" className="catalog-search">
            <input
              name="q"
              type="search"
              defaultValue={query}
              aria-label="ابحث عن مطبوعات"
              placeholder="بتدور على إيه؟ كروت، فلاير، استيكر…"
              maxLength={80}
            />
            <button aria-label="بحث">
              <Search size={21} />
            </button>
          </form>
          <nav
            id="shop-menu"
            onClick={() => setOpen(false)}
            className={open ? "nav open" : "nav"}
            aria-label="القائمة الرئيسية"
          >
            <Link href="/#products" onClick={() => setOpen(false)}>
              كل المطبوعات
            </Link>
            <Link href="/quote">طلب عرض سعر</Link>
            <Link href="/track">تتبّع طلبك</Link>
            <Link href="/guide">دليل الطباعة</Link>
          </nav>
          <div className="row">
            <Link className="bag" href="/cart" aria-label="سلة المشتريات">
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
            <Image src="/shop/logo.png" alt="مطبعتي" width={114} height={47} />
          </Link>
          <p>
            أفكارك تستاهل تطلع للنور.
            <br />
            وإحنا نطبعها على ذوقك.
          </p>
        </div>
        <div>
          <h3>خلّينا نساعدك</h3>
          <Link href="/guide">تجهيز ملفات الطباعة</Link>
          <Link href="/track">تتبّع الطلب</Link>
          <Link href="/policies">الشحن وسياسة الطلبات</Link>
        </div>
        <div>
          <h3>على تواصل</h3>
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
  eager = false,
  alt = "",
}: {
  kind?: string;
  image?: string;
  color?: string;
  hero?: boolean;
  eager?: boolean;
  alt?: string;
}) {
  const fallback: Record<string, string> = {
    cards: "printing-business-cards",
    flyers: "printing-flyers",
    stationery: "printing-letterheads",
    packaging: "custom-boxes-design",
  };
  return (
    <div
      className={`artwork art-${kind} ${hero ? "hero-art" : ""}`}
      style={{ backgroundColor: color }}
      aria-hidden={!alt}
    >
      <Image
        fill
        src={`/shop/${image || fallback[kind]}.webp`}
        alt={alt}
        fetchPriority={eager || hero ? "high" : "auto"}
        sizes={
          hero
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
function Samples({ catalog }: { catalog: PublicCatalog }) {
  const [index, setIndex] = useState(0);
  const items = printIndex(catalog);
  const samples = [
    "printing-presentation-folders",
    "flyers",
    "printing-flyers",
    "business-cards",
    "printing-business-cards",
    "printing-stickers",
  ].flatMap((id) => items.filter((p) => p.id === id));
  const sample = samples[index];
  if (!sample)
    return (
      <Artwork
        hero
        image="printing-presentation-folders"
        alt="نموذج حافظة مستندات مطبعتي"
      />
    );
  return (
    <div className="samples">
      <Link href={`/products/${sample.slug}`}>
        <Artwork
          hero
          kind={sample.artwork}
          image={sample.image}
          alt={sample.name}
        />
      </Link>
      <div className="sample-caption">
        <button
          aria-label="النموذج السابق"
          onClick={() =>
            setIndex((index + samples.length - 1) % samples.length)
          }
        >
          <ChevronRight />
        </button>
        <Link aria-live="polite" href={`/products/${sample.slug}`}>
          {sample.name} <ArrowUpLeft size={17} />
        </Link>
        <button
          aria-label="النموذج التالي"
          onClick={() => setIndex((index + 1) % samples.length)}
        >
          <ChevronLeft />
        </button>
      </div>
    </div>
  );
}
function ProductGuide({ items }: { items: ReturnType<typeof printIndex> }) {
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
              {item.instant ? "احسب السعر" : "اطلب عرض سعر"}
              <ChevronLeft size={16} />
            </b>
          </Link>
        ))}
      </div>
      <Link className="text-link" href="/quote">
        محتاج مساعدة في حاجة تانية؟ اوصف لنا فكرتك
      </Link>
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
  const [sort, setSort] = useState(false);
  const all = printIndex(catalog);
  const categories = catalog.categories.filter((c) =>
    all.some((p) => p.categoryId === c.id || p.otherCategories.includes(c.id)),
  );
  const products = all.filter(
    (item) =>
      matches(item, query) &&
      (!category ||
        item.categoryId === category ||
        item.otherCategories.includes(category)) &&
      (mode === "all" || (mode === "instant") === item.instant),
  );
  if (sort) products.sort((a, b) => a.name.localeCompare(b.name, "ar"));
  const filtered = !!(category || query);
  return (
    <>
      <Header catalog={catalog} query={query} />
      <main id="main">
        {!filtered && (
          <div className="sample-stage">
            <section className="container hero">
              <div className="hero-copy">
                <h1>{catalog.settings.headline}</h1>
                <p>
                  {catalog.demo
                    ? "اختار المنتج وشوف سعره، أو ابعت لنا فكرتك لو محتاج مساعدة في المقاس والخامة."
                    : catalog.settings.description}
                </p>
                <div className="row">
                  <Link href="#products" className="button">
                    تصفّح المطبوعات <ChevronLeft size={21} />
                  </Link>
                  <Link href="/quote" className="button secondary">
                    <ClipboardList size={20} /> اطلب عرض سعر
                  </Link>
                </div>
              </div>
              <Samples catalog={catalog} />
            </section>
          </div>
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
                <h2>إيه اللي محتاج تطبعه؟</h2>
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
                <option value="instant">سعر فوري</option>
                <option value="request">عرض سعر</option>
              </select>
              <select
                aria-label="ترتيب المنتجات"
                value={sort ? "name" : "default"}
                onChange={(e) => setSort(e.target.value === "name")}
              >
                <option value="default">ترتيب المطبعة</option>
                <option value="name">حسب الاسم</option>
              </select>
            </div>
          </div>
          <div
            className="category-tabs"
            role="group"
            aria-label="تصنيف المطبوعات"
          >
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
          </div>
          {!filtered && <ProductGuide items={all} />}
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
                <Link className="text-link" href="/quote">
                  اوصف لنا اللي محتاجه
                </Link>
              </div>
            )}
            {products.map((product, index) => (
              <Link
                className="product-card"
                href={`/products/${product.slug}`}
                key={product.id}
              >
                <div className="product-picture">
                  <Artwork
                    eager={filtered && index === 0}
                    kind={product.artwork}
                    color={product.color}
                    image={product.image}
                  />
                </div>
                <h3>{product.name}</h3>
                <p>{description(product, catalog)}</p>
                <span
                  className={
                    product.instant ? "product-cta" : "product-cta manual"
                  }
                >
                  {product.instant ? (
                    <>
                      <Calculator size={17} /> احسب السعر
                    </>
                  ) : (
                    <>
                      <ClipboardList size={17} /> اطلب عرض سعر
                    </>
                  )}
                </span>
              </Link>
            ))}
          </div>
        </section>
        <section className="container why-section">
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
        </section>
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
        {catalog.demo && !catalog.settings.banner && (
          <p className="notice">
            نسخة تجريبية ببيانات وأسعار غير معتمدة. لا تستخدم بيانات حقيقية.
          </p>
        )}
        {children}
      </main>
      <Footer catalog={catalog} />
    </>
  );
}
export function ProductBuilder({
  catalog,
  product,
}: {
  catalog: PublicCatalog;
  product: PublicCatalog["products"][number];
}) {
  const [line, setLine] = useState<LineInput>(() => firstLine(product));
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
      </div>
      <div className="grid two product-detail">
        <div className="product-sample">
          <Artwork
            eager
            alt={product.name}
            kind={product.artwork}
            color={product.color}
            image={product.image}
          />
          <div className="file-tips">
            <FileCheck />
            <p>
              تصميمك في أمان. بنراجع الملف قبل الطباعة.
              <br />
              <Link href="/guide" className="text-link">
                شوف إرشادات تجهيز الملف ↖
              </Link>
            </p>
          </div>
        </div>
        <div className="stack">
          <div>
            <div className="eyebrow">
              {product.listed ? "سعر الباقة" : "تسعير فوري حسب اختيارك"}
            </div>
            <h1 className="page-title">{product.name}</h1>
            <p className="muted">{description(product, catalog)}</p>
          </div>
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
          <div className="quote-box job-price">
            <div aria-live="polite" aria-atomic="true">
              {quote ? (
                <>
                  <div className="price-row">
                    <strong>
                      {product.listed
                        ? "إجمالي الباقة"
                        : `إجمالي ${line.quantity} قطعة`}
                    </strong>
                    <bdi className="price">{egp(quote.price)}</bdi>
                  </div>
                  <p>{quote.options}</p>
                  <p className="muted">
                    {!product.listed && (
                      <>
                        <bdi>{egp(quote.unitPrice)}</bdi> للقطعة ·{" "}
                      </>
                    )}
                    الشحن بيتحسب عند الطلب
                  </p>
                </>
              ) : (
                <p>{priceError || "جاري حساب السعر…"}</p>
              )}
            </div>
            {priceError && (
              <button className="button secondary" onClick={calculate}>
                إعادة حساب السعر
              </button>
            )}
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
          </div>
          <details>
            <summary>الشحن حسب المحافظة</summary>
            {catalog.shipping.map((s) => (
              <p key={s.id}>
                {s.name} · {egp(s.fee)}
              </p>
            ))}
            <p>
              موعد التسليم بيتأكد بعد مراجعة الطلب. لو منطقتك مش موجودة اطلب عرض
              سعر.
            </p>
          </details>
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
            onClick={() => {
              if (readCart().length >= 20)
                return setError("السلة فيها ٢٠ بند. راجع السلة الأول.");
              saveCart([
                ...readCart(),
                {
                  ...line,
                  uploadId,
                  artworkNote: note,
                  key: crypto.randomUUID(),
                  name: product.name,
                  fileName,
                  options: quote!.options,
                  price: quote!.price,
                },
              ]);
              setAdded(true);
              setFile(undefined);
              setNote("");
              setUploadId(undefined);
              setFileName("");
            }}
          >
            أضف للسلة{" "}
            {quote && <span aria-hidden="true"> · {egp(quote.price)}</span>}{" "}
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
