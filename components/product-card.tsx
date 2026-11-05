import Image from "next/image";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { CategoryIcon } from "@/components/category-icon";
import { isProductDirectReady, type ProductWithCategory } from "@/lib/catalog";

export function ProductCard({ product }: { product: ProductWithCategory }) {
  const directReady = isProductDirectReady(product);
  // Only local uploads are renderable: the CSP restricts images to this
  // origin, and next/image refuses unconfigured remote hosts. Anything else
  // (external URL, data URI) falls back to the category icon instead of
  // crashing the page.
  const localImage =
    product.image_url && product.image_url.startsWith("/") ? product.image_url : null;
  return (
    <article className="card group flex h-full flex-col overflow-hidden transition-shadow hover:shadow-lg">
      <Link
        href={`/products/${product.slug}`}
        className="paper-grid relative flex h-40 items-center justify-center border-b border-line bg-surface-muted"
        aria-hidden
        tabIndex={-1}
      >
        {localImage ? (
          <Image
            src={localImage}
            alt=""
            fill
            sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
            className="object-cover"
          />
        ) : (
          <span className="flex size-16 items-center justify-center rounded-2xl border border-line bg-white text-brand shadow-sm transition-transform group-hover:-translate-y-0.5">
            <CategoryIcon name={product.category_icon} className="size-8" />
          </span>
        )}
        <span className="absolute top-3 start-3 badge badge-strong">
          {directReady ? "سعر فوري" : "طلب عرض سعر"}
        </span>
      </Link>

      <div className="flex flex-1 flex-col p-5">
        {product.category_name && (
          <p className="text-xs font-medium text-ink-muted">
            {product.category_name}
          </p>
        )}
        <h3 className="mt-1 text-lg font-semibold text-brand">
          <Link href={`/products/${product.slug}`} className="hover:underline">
            {product.name_ar}
          </Link>
        </h3>
        {product.short_description && (
          <p className="mt-2 line-clamp-3 text-sm leading-6 text-ink-secondary">
            {product.short_description}
          </p>
        )}
        <Link
          href={`/products/${product.slug}`}
          className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:text-brand-deep"
        >
          التفاصيل والطلب
          <ArrowLeft className="size-4" aria-hidden />
        </Link>
      </div>
    </article>
  );
}
