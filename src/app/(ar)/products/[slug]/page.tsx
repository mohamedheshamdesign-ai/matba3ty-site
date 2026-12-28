import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { cache } from "react";
import Link from "next/link";
import { readState } from "@/lib/storage";
import { publicCatalogForState } from "@/lib/pricing";
import { productPage, shellCatalog } from "@/lib/listing";
import { ProductPhotos, StoreFrame, Artwork, RelatedProducts } from "@/components/v2/storefront";
import { ProductConfigurator } from "@/components/v2/product";
import { ProductDetailsSection } from "@/components/product-details";
import { WhatsAppLeadLink } from "@/components/whatsapp-lead-link";
import listings from "@/lib/listings.json";
import { egp } from "@/lib/client";
import { description, shortBasis, startingPriceInfo } from "@/lib/discovery";
import { productData, productInfo, translated } from "@/lib/discoverability";
import { categoryPath } from "@/lib/categories";
import { anchorBase } from "@/lib/approved-prices";
import { whatsappUrl } from "@/lib/whatsapp-order";

const getCatalog = cache(async () => publicCatalogForState(await readState()));
// On-demand ISR: no slugs are prerendered at build time, so the build never
// needs production database secrets. The first visit generates the page and
// dashboard saves refresh it at once; the configurator still prices every
// line on the server, so a cached page can never sell at an old price.
// ?qty= and ?edit= are applied in the browser by ProductConfigurator.
export const revalidate = 60;
export const dynamicParams = true;
export function generateStaticParams() {
  return [];
}
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const catalog = await getCatalog();
  const product = [...catalog.products, ...catalog.inquiries].find((item) => item.slug === slug);
  if (!product)
    return {
      title: listings.products.find((item) => `shop-${item.slug}` === slug)?.name || "المنتج مش موجود",
      robots: { index: false },
    };
  const about = description(product, catalog) || product.shortDescription || "";
  if (product.saleMode === "quote")
    return productInfo(product, `${product.name} من مطبعتي — ابعت المقاس والكمية واطلب عرض سعر. ${about} التأكيد على واتساب قبل التنفيذ.`);
  const base = anchorBase(product);
  const priceNote = catalog.settings.pricesVerified ? ""
    : base ? ` (سعر ${base.unitLabel} ${base.price} جنيه معتمد، والكميات الأكبر أو الإضافات سعرها مبدئي يُأكد على واتساب)`
    : " (سعر مبدئي يُأكد على واتساب)";
  return productInfo(product, `${product.name} من مطبعتي — اختيارات بسيطة والسعر ظاهر قبل الطلب${priceNote}. ${about} أكد على واتساب وهنأكد التنفيذ معاك قبل ما نبدأ.`);
}

export default async function ProductPage({ params }: Props) {
  const { slug } = await params;
  const full = await getCatalog();
  const page = productPage(full, slug);
  if (!page) {
    const archived = listings.products.find((item) => `shop-${item.slug}` === slug);
    if (!archived) notFound();
    const catalog = shellCatalog(full);
    return (
      <StoreFrame catalog={catalog}>
        <div className="product-layout">
          <Artwork image={archived.slug} alt={archived.name} />
          <div className="stack">
            <h1 className="page-title">{archived.name}</h1>
            <p>المنتج ده مش متاح للطلب من الموقع حاليًا، لكن تقدر تسألنا عنه على واتساب.</p>
            {catalog.settings.whatsapp
              ? <WhatsAppLeadLink className="button whatsapp"
                  href={whatsappUrl(catalog.settings.whatsapp, `أهلًا مطبعتي، عايز أستفسر عن ${archived.name}.`)}
                  lead={{ origin: "product", productName: archived.name }}>اسأل على واتساب</WhatsAppLeadLink>
              : <Link className="button" href="/contact">تواصل مع مطبعتي</Link>}
            <Link className="text-link" href="/products">شوف كل المطبوعات</Link>
          </div>
        </div>
      </StoreFrame>
    );
  }
  const { product, catalog, related } = page;
  const category = catalog.categories.find((item) => item.id === product.categoryId);
  const about = description(product, full);
  const start = startingPriceInfo(product);
  return (
    <StoreFrame catalog={catalog} hideFloating activeCategory={product.categoryId}>
      <script type="application/ld+json"
        dangerouslySetInnerHTML={productData(product, about, false, category, catalog.settings.pricesVerified)} />
      <nav className="breadcrumb" aria-label="مسار التنقل">
        <Link href="/">الرئيسية</Link> <span aria-hidden="true">/</span>{" "}
        <Link href="/products">المطبوعات</Link>{" "}
        {category && <><span aria-hidden="true">/</span> <Link href={categoryPath(category.id)}>{category.name}</Link>{" "}</>}
        <span aria-hidden="true">/</span> <span aria-current="page">{product.name}</span>
      </nav>
      <div className="product-layout">
        <div className="product-media"><ProductPhotos product={product} /></div>
        <div className="config">
          <div className="config-head">
            <h1 className="page-title">{product.name}</h1>
            {about && <p className="lead">{about}</p>}
            {start && (
              <p className="config-start">
                {product.saleMode === "quote" ? "يبدأ من" : "ابتداءً من"} <strong><bdi>{egp(start.price)}</bdi></strong> · {shortBasis(start.basis)}
              </p>
            )}
            {translated(product) && <Link className="text-link" lang="en" dir="ltr" href={`/en/products/${product.slug}`}>English</Link>}
          </div>
          <ProductConfigurator key={product.id} catalog={catalog} product={product} />
        </div>
      </div>
      <ProductDetailsSection product={product} />
      <RelatedProducts items={related} />
    </StoreFrame>
  );
}
