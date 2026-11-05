import Link from "next/link";
import {
  ArrowLeft,
  BadgeCheck,
  FileCheck2,
  MessagesSquare,
  Printer,
  Search,
  Sparkles,
} from "lucide-react";
import { CategoryIcon } from "@/components/category-icon";
import { ProductCard } from "@/components/product-card";
import { listCategoriesWithCounts, listProducts } from "@/lib/catalog";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

const STEPS = [
  {
    icon: Search,
    title: "اختر المنتج",
    text: "تصفح المنتجات والخدمات وحدد ما يناسب احتياجك.",
  },
  {
    icon: MessagesSquare,
    title: "أرسل التفاصيل",
    text: "شاركنا المقاس والكمية والملفات المطلوبة.",
  },
  {
    icon: FileCheck2,
    title: "راجع عرض السعر",
    text: "نراجع المتطلبات ونرسل عرض سعر واضح قبل التنفيذ.",
  },
  {
    icon: Printer,
    title: "استلم مطبوعاتك",
    text: "بعد الاعتماد نبدأ التنفيذ وترتيب التسليم معك.",
  },
] as const;

export default function HomePage() {
  const settings = getSettings();
  // Only advertise categories that currently have a published product, so a
  // visitor never lands on an empty category from the home page.
  const categories = listCategoriesWithCounts(true).filter(
    (category) => category.active_product_count > 0,
  );
  const featured = listProducts({ featured: true, limit: 6 });

  return (
    <>
      <section className="hero-mesh text-white">
        <div className="container-page grid gap-10 py-16 sm:py-20 lg:grid-cols-[1.15fr_0.85fr] lg:items-center lg:py-24">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs text-white/85">
              <Sparkles className="size-3.5" aria-hidden />
              {settings.announcement || settings.tagline || "جودة · سرعة · ثقة"}
            </span>
            <h1 className="mt-5 max-w-2xl text-3xl leading-tight font-semibold text-white sm:text-4xl lg:text-5xl">
              {settings.homepageHeroTitle || "مطبوعات تُقال بعناية"}
            </h1>
            <p className="mt-4 max-w-xl text-base leading-8 text-white/75 sm:text-lg">
              {settings.homepageHeroText ||
                "بطاقات عمل، فلايرات، تغليف، بانرات وهدايا دعائية — صمّمها معنا واطبعها بجودة تليق بعلامتك."}
            </p>

            <form action="/search" className="mt-7 flex max-w-xl gap-2">
              <label htmlFor="home-search" className="sr-only">
                ابحث عن منتج
              </label>
              <input
                id="home-search"
                name="q"
                type="search"
                placeholder="ابحث عن بطاقات عمل، فلايرات، بانرات…"
                className="field border-white/20 bg-white/95"
                autoComplete="off"
              />
              <button type="submit" className="btn-primary shrink-0">
                <Search className="size-4" aria-hidden />
                بحث
              </button>
            </form>

            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/products" className="btn-primary">
                تصفح المنتجات
                <ArrowLeft className="size-4" aria-hidden />
              </Link>
              <Link
                href="/quote"
                className="btn-secondary border-white/25 bg-white/10 text-white hover:border-white/60 hover:bg-white/15"
              >
                اطلب عرض سعر
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            {categories.length > 0 ? (
              categories.slice(0, 6).map((category) => (
                <Link
                  key={category.id}
                  href={`/products?category=${encodeURIComponent(category.slug)}`}
                  className="rounded-xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm transition-colors hover:border-white/35 hover:bg-white/15"
                >
                  <CategoryIcon name={category.icon} className="size-6 text-white/85" />
                  <p className="mt-3 text-sm font-semibold text-white">
                    {category.name_ar}
                  </p>
                </Link>
              ))
            ) : (
              <Link
                href="/quote"
                className="col-span-2 rounded-xl border border-white/15 bg-white/10 p-5 backdrop-blur-sm transition-colors hover:border-white/35 hover:bg-white/15"
              >
                <p className="text-sm font-semibold text-white">تصفح كل المنتجات</p>
                <p className="mt-1 text-xs leading-5 text-white/70">
                  تصنيفات المنتجات ستظهر هنا عند توفرها — ابدأ بعرض السعر مباشرة.
                </p>
              </Link>
            )}
          </div>
        </div>
      </section>

      <section className="container-page py-14 sm:py-16">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-accent-cyan">التصنيفات</p>
            <h2 className="mt-1 text-2xl font-semibold sm:text-3xl">
              ابدأ من نوع المطبوعات
            </h2>
          </div>
          <Link href="/products" className="btn-ghost">
            كل المنتجات
            <ArrowLeft className="size-4" aria-hidden />
          </Link>
        </div>

        <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {categories.map((category) => (
            <Link
              key={category.id}
              href={`/products?category=${encodeURIComponent(category.slug)}`}
              className="card group flex flex-col items-start gap-3 p-5 transition-colors hover:border-line-strong"
            >
              <span className="flex size-11 items-center justify-center rounded-lg bg-surface-muted text-brand transition-colors group-hover:bg-brand group-hover:text-white">
                <CategoryIcon name={category.icon} className="size-5" />
              </span>
              <span className="text-sm font-semibold text-brand">
                {category.name_ar}
              </span>
              {category.description && (
                <span className="line-clamp-2 text-xs leading-5 text-ink-muted">
                  {category.description}
                </span>
              )}
            </Link>
          ))}
        </div>
        {categories.length === 0 && (
          <div className="card mt-8 p-6 text-center">
            <p className="text-sm text-ink-secondary">
              التصنيفات ستُضاف قريباً. يمكنك تصفح كل المنتجات الآن.
            </p>
            <Link href="/products" className="btn-primary mt-4">
              تصفح المنتجات
              <ArrowLeft className="size-4" aria-hidden />
            </Link>
          </div>
        )}
      </section>

      {featured.length > 0 && (
        <section className="border-y border-line bg-surface-muted">
          <div className="container-page py-14 sm:py-16">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-accent-cyan">
                  الأكثر طلباً
                </p>
                <h2 className="mt-1 text-2xl font-semibold sm:text-3xl">
                  منتجات مختارة
                </h2>
              </div>
              <Link href="/products" className="btn-secondary">
                تصفح الكل
                <ArrowLeft className="size-4" aria-hidden />
              </Link>
            </div>
            <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {featured.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          </div>
        </section>
      )}

      <section className="container-page py-14 sm:py-16">
        <div className="max-w-2xl">
          <p className="text-sm font-semibold text-accent-cyan">كيف نعمل</p>
          <h2 className="mt-1 text-2xl font-semibold sm:text-3xl">
            من الفكرة إلى المطبوع
          </h2>
          <p className="mt-3 text-sm leading-7 text-ink-secondary">
            خطوات واضحة، ومراجعة لكل تفصيل قبل بدء التنفيذ.
          </p>
        </div>

        <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((step, index) => (
            <li key={step.title} className="card p-5">
              <div className="flex items-center justify-between">
                <span className="flex size-10 items-center justify-center rounded-lg bg-brand text-white">
                  <step.icon className="size-5" aria-hidden />
                </span>
                <span className="text-2xl font-semibold text-line-strong">
                  {String(index + 1).padStart(2, "0")}
                </span>
              </div>
              <h3 className="mt-4 text-base font-semibold">{step.title}</h3>
              <p className="mt-1.5 text-sm leading-6 text-ink-secondary">
                {step.text}
              </p>
            </li>
          ))}
        </ol>
      </section>

      <section className="container-page pb-16">
        <div className="hero-mesh overflow-hidden rounded-2xl px-6 py-10 text-white sm:px-10 sm:py-12">
          <div className="flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-2xl">
              <p className="inline-flex items-center gap-2 text-sm font-semibold text-white/80">
                <BadgeCheck className="size-4" aria-hidden />
                عرض سعر مؤكد قبل التنفيذ
              </p>
              <h2 className="mt-2 text-2xl font-semibold text-white sm:text-3xl">
                عندك مواصفات أو ملف جاهز؟
              </h2>
              <p className="mt-3 text-sm leading-7 text-white/75">
                أرسل التفاصيل أو الملف، وسنراجع الطلب ونرد بعرض سعر واضح. لا
                نعرض أسعاراً غير مؤكدة.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link href="/quote" className="btn-primary bg-white text-brand hover:bg-white/90">
                اطلب عرض سعر
                <ArrowLeft className="size-4" aria-hidden />
              </Link>
              <Link
                href="/contact"
                className="btn-secondary border-white/30 bg-transparent text-white hover:border-white/60 hover:bg-white/10"
              >
                تواصل معنا
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
