"use client";
import Link from "next/link";
import Image from "next/image";
import { firstLine, Options } from "./options";
import { useEffect, useState } from "react";
import {
  ArrowUpLeft,
  ShoppingBag,
  Menu,
  X,
  Check,
  Package,
  Truck,
  FileCheck,
} from "lucide-react";
import type { PublicCatalog } from "@/lib/pricing";
import type { LineInput } from "@/lib/schema";
import { uploadFile, egp } from "@/lib/client";

export type CartItem = LineInput & {
  key: string;
  name: string;
  options: string;
  fileName: string;
  price: string;
};
export function readCart(): CartItem[] {
  try {
    return JSON.parse(localStorage.getItem("mt_cart") || "[]");
  } catch {
    return [];
  }
}
export function saveCart(items: CartItem[]) {
  localStorage.setItem("mt_cart", JSON.stringify(items));
  window.dispatchEvent(new Event("cart-change"));
}

export function Header({ catalog }: { catalog: PublicCatalog }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <a className="skip" href="#main">
        انتقل للمحتوى
      </a>
      {catalog.settings.banner && (
        <div className="announcement">{catalog.settings.banner}</div>
      )}
      <header className="site-header">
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
          <nav
            className={open ? "nav open" : "nav"}
            aria-label="القائمة الرئيسية"
          >
            <Link href="/#products" onClick={() => setOpen(false)}>
              كل المطبوعات
            </Link>
            {catalog.categories.slice(0, 3).map((item) => (
              <Link
                key={item.id}
                href={`/?category=${item.id}#products`}
                onClick={() => setOpen(false)}
              >
                {item.name}
              </Link>
            ))}
            <Link href="/track">تتبّع طلبك</Link>
            <Link href="/contact">تواصل معنا</Link>
          </nav>
          <div className="row">
            <Link className="bag" href="/cart" aria-label="سلة المشتريات">
              <ShoppingBag size={21} />
              <span>السلة</span>
            </Link>
            <button
              type="button"
              className="menu-button"
              onClick={() => setOpen(!open)}
              aria-expanded={open}
              aria-label="فتح القائمة"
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
}: {
  kind?: string;
  image?: string;
  color?: string;
  hero?: boolean;
  eager?: boolean;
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
      aria-hidden="true"
    >
      <Image
        fill
        src={`/shop/${image || fallback[kind]}.webp`}
        alt=""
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
export function Home({
  catalog,
  category,
}: {
  catalog: PublicCatalog;
  category?: string;
}) {
  const [active, setActive] = useState(category || "all");
  const products = catalog.products.filter(
    (item) =>
      active === "all" ||
      item.categoryId === active ||
      item.otherCategories?.includes(active),
  );
  return (
    <>
      <Header catalog={catalog} />
      <main id="main">
        <section className="container hero">
          <div className="hero-copy">
            <h1>{catalog.settings.headline}</h1>
            <p>{catalog.settings.description}</p>
            <Link href="#products" className="button">
              اختار مطبوعاتك <ArrowUpLeft size={21} />
            </Link>
            <div className="hero-proof">
              <span>
                <Check size={16} /> سعر واضح قبل الطلب
              </span>
              <span>
                <Check size={16} /> خامات على اختيارك
              </span>
            </div>
          </div>
          <Artwork hero image="printing-presentation-folders" color="#172039" />
        </section>
        <div className="trust-strip">
          <div className="container row between">
            <span>
              <FileCheck /> مراجعة ملفك قبل الطباعة
            </span>
            <span>
              <Package /> كميات تناسب شغلك
            </span>
            <span>
              <Truck /> توصيل لحد بابك
            </span>
          </div>
        </div>
        <section className="section container" id="products">
          <div className="row between section-heading">
            <div>
              <h2>اختار نوع الطباعة</h2>
            </div>
          </div>
          <div
            className="category-tabs"
            role="group"
            aria-label="تصنيف المطبوعات"
          >
            <button
              className={active === "all" ? "active" : ""}
              onClick={() => setActive("all")}
            >
              كل المطبوعات
            </button>
            {catalog.categories.map((item) => (
              <button
                key={item.id}
                className={active === item.id ? "active" : ""}
                onClick={() => setActive(item.id)}
              >
                {item.name}
              </button>
            ))}
          </div>
          <div className="product-grid">
            {!products.length && (
              <p>
                مفيش منتجات متاحة هنا حاليًا.{" "}
                <Link className="text-link" href="/contact">
                  تواصل معنا
                </Link>
              </p>
            )}
            {products.map((product) => (
              <Link
                className="product-card"
                href={`/products/${product.slug}`}
                key={product.id}
              >
                <div className="product-picture">
                  <Artwork
                    kind={product.artwork}
                    color={product.color}
                    image={product.image}
                  />
                  <span className="picture-arrow">
                    <ArrowUpLeft size={21} />
                  </span>
                </div>
                <h3>{product.name}</h3>
                {product.description &&
                  product.description !== catalog.settings.description && (
                    <p>{product.description}</p>
                  )}
                <span className="product-cta">
                  المواصفات والسعر <ArrowUpLeft size={16} />
                </span>
              </Link>
            ))}
          </div>
        </section>
        <section className="container why-section">
          <div>
            <div className="eyebrow">بسيطة من أولها لآخرها</div>
            <h2>
              شغلك له طابع.
              <br />
              خلّي مطبوعاتك تقول كده.
            </h2>
            <Link href="/guide" className="text-link">
              دليلك لملف طباعة مظبوط ↖
            </Link>
          </div>
          <ol className="steps">
            <li>
              <b>01</b>
              <div>
                <h3>على اختيارك</h3>
                <p>مقاس وخامة وتشطيب. اختار التفاصيل وشوف السعر فورًا.</p>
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
                <h3>لحد عندك</h3>
                <p>كمّل بياناتك وتابع طلبك خطوة بخطوة.</p>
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
        {!catalog.settings.pricesVerified && (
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
  const [percent, setPercent] = useState(0);
  const [added, setAdded] = useState(false);
  async function change(next: LineInput) {
    setLine(next);
    setQuote(null);
    setAdded(false);
    setError("");
  }
  function calculate() {
    setQuote(null);
    setError("");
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
        if (!controller.signal.aborted) setError((error as Error).message);
      }
    }, 350);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [line, refresh]);
  async function upload(file?: File) {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      setAdded(false);
      setFileName("");
      setPercent(0);
      setLine((previous) => ({ ...previous, uploadId: undefined }));
      const result = await uploadFile(file, "design", setPercent);
      setLine((previous) => ({ ...previous, uploadId: result.id }));
      setFileName(result.name);
    } catch (error) {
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
        <div>
          <Artwork
            eager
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
            <div className="eyebrow">تفاصيل على مزاجك</div>
            <h1 className="page-title">{product.name}</h1>
            <p className="muted">{product.description}</p>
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
          <div className="quote-box">
            <div aria-live="polite">
              {quote ? (
                <>
                  <span className="price">{egp(quote.price)}</span>
                  <p className="muted">
                    {!product.listed && `${egp(quote.unitPrice)} للقطعة · `}{" "}
                    الشحن بيتحسب عند الطلب
                  </p>
                </>
              ) : (
                <p>احسب سعر مواصفاتك الحالية</p>
              )}
            </div>
            <button
              className="button secondary"
              disabled={busy}
              onClick={calculate}
            >
              احسب السعر
            </button>
          </div>
          <label className="upload-box">
            ارفع تصميمك
            <input
              type="file"
              accept=".pdf,.ai,.psd,.png,.jpg,.jpeg"
              disabled={busy}
              onChange={(event) => {
                upload(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
            {busy && (
              <progress max={100} value={percent}>
                {percent}%
              </progress>
            )}
            <small>
              {fileName || "PDF / AI / PSD / PNG / JPG — بحد أقصى ٢٠ ميجا"}
            </small>
          </label>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <button
            className="button"
            disabled={busy || added || !quote || !line.uploadId}
            onClick={() => {
              saveCart([
                ...readCart(),
                {
                  ...line,
                  key: crypto.randomUUID(),
                  name: product.name,
                  fileName,
                  options: quote!.options,
                  price: quote!.price,
                },
              ]);
              setAdded(true);
              setLine((previous) => ({ ...previous, uploadId: undefined }));
              setFileName("");
            }}
          >
            أضف للسلة <ShoppingBag size={19} />
          </button>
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
