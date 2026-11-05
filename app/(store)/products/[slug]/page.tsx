import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Check, FileUp, MessageCircle, Ruler } from "lucide-react";
import { CategoryIcon } from "@/components/category-icon";
import { ProductCard } from "@/components/product-card";
import { ProductConfigurator } from "@/components/product-configurator";
import {
  getProductWithCategory,
  isProductDirectReady,
  listRelatedProducts,
} from "@/lib/catalog";
import { parseProductOptions } from "@/lib/product-options";
import { getSettings, normalizeWhatsAppNumber } from "@/lib/settings";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const product = getProductWithCategory(slug);
  if (!product) return { title: "المنتج غير موجود" };
  return {
    title: product.name_ar,
    description:
      product.short_description ||
      product.description ||
      `${product.name_ar} من مطبعتي — اطلب عرض سعر مؤكد.`,
    alternates: { canonical: `/products/${product.slug}` },
    openGraph: {
      title: product.name_ar,
      description: product.short_description || undefined,
    },
  };
}

export default async function ProductPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const product = getProductWithCategory(slug);
  if (!product) notFound();

  const options = parseProductOptions(product.options_json);
  const directReady = isProductDirectReady(product) && options.fields.length > 0;
  const settings = getSettings();
  const related = listRelatedProducts(product.id, product.category_id, 3).filter(
    (item) => item.id !== product.id,
  );
  const quoteHref = `/quote?product=${encodeURIComponent(product.id)}`;
  const whatsappNumber = normalizeWhatsAppNumber(settings.whatsapp || "");
  const whatsappHref = whatsappNumber
    ? `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(
        `مرحباً، أريد الاستفسار عن: ${product.name_ar}`,
      )}`
    : "";
  // External image hosts are neither allowed by CSP nor by next/image config,
  // so only local uploads render as real images.
  const localImage =
    product.image_url && product.image_url.startsWith("/") ? product.image_url : null;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name_ar,
    description: product.short_description || product.description || undefined,
    category: product.category_name || undefined,
    brand: { "@type": "Brand", name: "مطبعتي" },
  };

  // Mirrors the visible breadcrumb nav above; no data beyond what is shown.
  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "الرئيسية", item: "/" },
      { "@type": "ListItem", position: 2, name: "المنتجات", item: "/products" },
      ...(product.category_slug
        ? [
            {
              "@type": "ListItem",
              position: 3,
              name: product.category_name ?? product.category_slug,
              item: `/products?category=${encodeURIComponent(product.category_slug)}`,
            },
          ]
        : []),
      {
        "@type": "ListItem",
        position: product.category_slug ? 4 : 3,
        name: product.name_ar,
        item: `/products/${product.slug}`,
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(breadcrumbJsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <div className="container-page py-8 sm:py-12">
        <nav className="text-xs text-ink-muted" aria-label="مسار التنقل">
          <Link href="/" className="hover:text-brand">
            الرئيسية
          </Link>
          <span className="mx-2">/</span>
          <Link href="/products" className="hover:text-brand">
            المنتجات
          </Link>
          {product.category_slug && (
            <>
              <span className="mx-2">/</span>
              <Link
                href={`/products?category=${encodeURIComponent(product.category_slug)}`}
                className="hover:text-brand"
              >
                {product.category_name}
              </Link>
            </>
          )}
          <span className="mx-2">/</span>
          <span className="text-ink-secondary">{product.name_ar}</span>
        </nav>

        <div className="mt-5 grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:gap-12">
          <div>
            <div className="paper-grid relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-2xl border border-line bg-surface-muted">
              {localImage ? (
                <Image
                  src={localImage}
                  alt={product.name_ar}
                  fill
                  sizes="(min-width: 1024px) 45vw, 100vw"
                  className="object-cover"
                  priority
                />
              ) : (
                <div className="text-center">
                  <span className="mx-auto flex size-20 items-center justify-center rounded-2xl border border-line bg-white text-brand shadow-sm">
                    <CategoryIcon name={product.category_icon} className="size-10" />
                  </span>
                  <p className="mt-4 text-sm font-medium text-ink-muted">
                    {product.category_name || "مطبوعات مطبعتي"}
                  </p>
                </div>
              )}
            </div>

            <ul className="mt-5 grid gap-3 sm:grid-cols-2">
              {[
                { icon: Check, title: "مراجعة قبل التنفيذ", text: "نراجع الملف والمواصفات أولاً." },
                { icon: FileUp, title: "أرسل ملفك", text: "يمكنك إرفاق التصميم مع الطلب." },
                { icon: MessageCircle, title: "تواصل واضح", text: "نرد على استفساراتك قبل البدء." },
                { icon: Ruler, title: "مواصفات دقيقة", text: "نؤكد المقاس والخامة والكمية." },
              ].map((item) => (
                <li key={item.title} className="flex gap-3 rounded-lg border border-line p-3">
                  <item.icon className="mt-0.5 size-4 shrink-0 text-accent-cyan" aria-hidden />
                  <span>
                    <span className="block text-xs font-semibold text-ink">
                      {item.title}
                    </span>
                    <span className="mt-0.5 block text-xs leading-5 text-ink-muted">
                      {item.text}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <span className="badge badge-strong">
              {directReady ? "سعر فوري حسب المواصفات" : "طلب عرض سعر"}
            </span>
            <h1 className="mt-3 text-3xl font-semibold sm:text-4xl">
              {product.name_ar}
            </h1>
            {product.short_description && (
              <p className="mt-3 text-base leading-8 text-ink-secondary">
                {product.short_description}
              </p>
            )}

            {options.specs.length > 0 && (
              <div className="mt-5">
                <h2 className="text-sm font-semibold">المواصفات المطلوبة</h2>
                <div className="mt-2 flex flex-wrap gap-2">
                  {options.specs.map((spec) => (
                    <span key={spec} className="badge">
                      {spec}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-6">
              {directReady ? (
                <ProductConfigurator
                  productId={product.id}
                  productName={product.name_ar}
                  unitLabel={product.unit_label}
                  fields={options.fields}
                  currency={settings.currency || "EGP"}
                />
              ) : (
                <div className="card border-brand/20 bg-brand/[0.03] p-5 sm:p-6">
                  <h2 className="text-lg font-semibold">
                    السعر حسب مواصفاتك
                  </h2>
                  <p className="mt-2 text-sm leading-7 text-ink-secondary">
                    هذا المنتج يحتاج مراجعة بشرية قبل تحديد السعر، لأن الخامات
                    والكميات والتشطيبات تؤثر عليه. أرسل تفاصيلك وسيصلك عرض سعر
                    واضح قبل التنفيذ — بدون أسعار تقديرية غير مؤكدة.
                  </p>
                  <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                    <Link href={quoteHref} className="btn-primary flex-1">
                      اطلب عرض سعر
                      <ArrowLeft className="size-4" aria-hidden />
                    </Link>
                    {whatsappHref && (
                      <a
                        href={whatsappHref}
                        target="_blank"
                        rel="noreferrer"
                        className="btn-secondary flex-1"
                      >
                        <MessageCircle className="size-4" aria-hidden />
                        واتساب
                      </a>
                    )}
                  </div>
                </div>
              )}
            </div>

            {product.description && (
              <div className="prose-ar mt-8 border-t border-line pt-6">
                <h2 className="text-base font-semibold">تفاصيل المنتج</h2>
                <p className="mt-2 text-sm leading-7">{product.description}</p>
                {options.note && (
                  <p className="mt-3 text-xs text-ink-muted">{options.note}</p>
                )}
              </div>
            )}
          </div>
        </div>

        {related.length > 0 && (
          <section className="mt-14 border-t border-line pt-10">
            <div className="flex items-end justify-between gap-4">
              <h2 className="text-2xl font-semibold">قد يهمك أيضاً</h2>
              <Link href="/products" className="btn-ghost">
                كل المنتجات
                <ArrowLeft className="size-4" aria-hidden />
              </Link>
            </div>
            <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {related.map((item) => (
                <ProductCard key={item.id} product={item} />
              ))}
            </div>
          </section>
        )}
      </div>
    </>
  );
}
