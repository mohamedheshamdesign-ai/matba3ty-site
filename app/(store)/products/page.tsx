import type { Metadata } from "next";
import Link from "next/link";
import { PackageSearch } from "lucide-react";
import { ProductCard } from "@/components/product-card";
import { listCategoriesWithCounts, listProducts } from "@/lib/catalog";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "المنتجات والخدمات",
  description:
    "تصفح منتجات وخدمات مطبعتي: بطاقات عمل، فلايرات، ستيكرات، تغليف، بانرات، تصميم وهدايا دعائية.",
};

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const categorySlug = first(params.category).slice(0, 80);
  const query = first(params.q).slice(0, 120);
  const allCategories = listCategoriesWithCounts(true);
  const activeCategory = categorySlug
    ? allCategories.find((category) => category.slug === categorySlug)
    : undefined;
  // Keep the currently selected category visible even when it has no products
  // yet, so the filter bar never "loses" the visitor's choice.
  const categories = allCategories.filter(
    (category) =>
      category.active_product_count > 0 || category.id === activeCategory?.id,
  );
  const products = listProducts({
    categorySlug: activeCategory?.slug,
    query: query || undefined,
    limit: 60,
  });

  return (
    <div className="container-page py-10 sm:py-14">
      <nav className="text-xs text-ink-muted" aria-label="مسار التنقل">
        <Link href="/" className="hover:text-brand">
          الرئيسية
        </Link>
        <span className="mx-2">/</span>
        <span className="text-ink-secondary">
          {activeCategory ? activeCategory.name_ar : "المنتجات والخدمات"}
        </span>
      </nav>

      <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold">
            {activeCategory ? activeCategory.name_ar : "المنتجات والخدمات"}
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-7 text-ink-secondary">
            {activeCategory?.description ||
              "اختر ما يناسبك وأرسل تفاصيلك. المنتجات التي لا يوجد لها سعر مؤكد تظهر كطلب عرض سعر."}
          </p>
        </div>
        <form action="/products" className="flex w-full max-w-sm gap-2">
          {activeCategory && (
            <input type="hidden" name="category" value={activeCategory.slug} />
          )}
          <label htmlFor="products-search" className="sr-only">
            بحث
          </label>
          <input
            id="products-search"
            name="q"
            type="search"
            defaultValue={query}
            placeholder="ابحث…"
            className="field"
            autoComplete="off"
          />
          <button type="submit" className="btn-secondary shrink-0">
            بحث
          </button>
        </form>
      </div>

      <div className="mt-6 flex flex-wrap gap-2">
        <Link
          href={query ? `/products?q=${encodeURIComponent(query)}` : "/products"}
          className={`badge ${
            !activeCategory ? "badge-strong" : "hover:border-line-strong"
          }`}
        >
          الكل
        </Link>
        {categories.map((category) => {
          const params = new URLSearchParams();
          params.set("category", category.slug);
          if (query) params.set("q", query);
          return (
            <Link
              key={category.id}
              href={`/products?${params.toString()}`}
              className={`badge ${
                activeCategory?.id === category.id
                  ? "badge-strong"
                  : "hover:border-line-strong"
              }`}
            >
              {category.name_ar}
            </Link>
          );
        })}
      </div>

      {products.length === 0 ? (
        <div className="card mt-10 flex flex-col items-center gap-3 px-6 py-14 text-center">
          <PackageSearch className="size-9 text-ink-muted" aria-hidden />
          <h2 className="text-lg font-semibold">
            {activeCategory && !query
              ? `لا توجد منتجات منشورة في «${activeCategory.name_ar}» بعد`
              : "لا توجد نتائج مطابقة"}
          </h2>
          <p className="max-w-md text-sm text-ink-secondary">
            {activeCategory && !query
              ? "نضيف المنتجات تباعاً بعد تأكيد أسعارها. يمكنك تصفح بقية الأقسام أو إرسال طلب مخصص بعرض سعر."
              : "جرّب كلمة بحث أخرى أو تصفح كل التصنيفات. ويمكنك دائماً إرسال طلب مخصص بعرض سعر."}
          </p>
          <div className="mt-2 flex flex-wrap justify-center gap-2">
            <Link href="/products" className="btn-secondary">
              كل المنتجات
            </Link>
            <Link href="/quote" className="btn-primary">
              اطلب عرض سعر مخصص
            </Link>
          </div>
        </div>
      ) : (
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      )}
    </div>
  );
}
