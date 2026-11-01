import type { Metadata } from "next";
import Link from "next/link";
import { Search } from "lucide-react";
import { ProductCard } from "@/components/product-card";
import { listProducts } from "@/lib/catalog";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "البحث",
  robots: { index: false, follow: true },
};

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const query = (Array.isArray(params.q) ? params.q[0] : params.q)?.trim().slice(0, 120) ?? "";
  const products = query ? listProducts({ query, limit: 60 }) : [];

  return (
    <div className="container-page py-10 sm:py-14">
      <h1 className="text-3xl font-semibold">البحث</h1>
      <form action="/search" className="mt-5 flex max-w-2xl gap-2">
        <label htmlFor="search-q" className="sr-only">
          ابحث
        </label>
        <input
          id="search-q"
          name="q"
          type="search"
          defaultValue={query}
          className="field"
          placeholder="اكتب اسم المنتج أو الخدمة…"
          autoComplete="off"
        />
        <button type="submit" className="btn-primary shrink-0">
          <Search className="size-4" aria-hidden />
          بحث
        </button>
      </form>

      {query ? (
        <>
          <p className="mt-5 text-sm text-ink-secondary">
            نتائج البحث عن «{query}»: {products.length}
          </p>
          {products.length > 0 ? (
            <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {products.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          ) : (
            <div className="card mt-6 p-6">
              <h2 className="text-lg font-semibold">لا توجد نتائج مطابقة</h2>
              <p className="mt-1 text-sm text-ink-secondary">
                جرّب كلمة مختلفة، أو تصفح كل المنتجات، أو أرسل طلب عرض سعر
                بتفاصيلك.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link href="/products" className="btn-primary">
                  كل المنتجات
                </Link>
                <Link href="/quote" className="btn-secondary">
                  طلب عرض سعر
                </Link>
              </div>
            </div>
          )}
        </>
      ) : (
        <p className="mt-5 text-sm text-ink-secondary">
          اكتب كلمة البحث لعرض المنتجات والخدمات.
        </p>
      )}
    </div>
  );
}
