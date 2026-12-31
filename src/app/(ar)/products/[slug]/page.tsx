import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { cache } from "react";
import Link from "next/link";
import { readFreshState } from "@/lib/storage";
import { publicCatalogForState } from "@/lib/pricing";
import { productPage, shellCatalog } from "@/lib/listing";
import { ProductMotion, ProductPhotos, StoreFrame, Artwork, RelatedProducts } from "@/components/v2/storefront";
import { ProductConfigurator } from "@/components/v2/product";
import { OurWork } from "@/components/v2/trust";
import { ProductDetailsSection } from "@/components/product-details";
import { WhatsAppLeadLink } from "@/components/whatsapp-lead-link";
import listings from "@/lib/listings.json";
import { egp } from "@/lib/client";
import { SIZE_NOTE } from "@/lib/size-text";
import { description, shortBasis, startingPriceInfo } from "@/lib/discovery";
import { productData, productInfo, productSummary, translated } from "@/lib/discoverability";
import { categoryPath } from "@/lib/categories";
import { anchorBase } from "@/lib/approved-prices";
import { whatsappUrl } from "@/lib/whatsapp-order";

const getCatalog = cache(async () => publicCatalogForState(await readFreshState()));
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
    return productInfo(product, productSummary(about, "ابعت المقاس والكمية لمطبعتي، ونأكد السعر على واتساب قبل التنفيذ."));
  // Only the base price the owner approved is quoted to search engines.
  const base = anchorBase(product);
  return productInfo(product, productSummary(about,
    `${base ? `${base.unitLabel} بـ ${base.price} جنيه قبل الشحن. ` : ""}اختار المواصفات من مطبعتي، ونأكد السعر على واتساب قبل التنفيذ.`));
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
          <Artwork size="main" image={archived.slug} alt={archived.name} />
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
      <div className="crumb-row">
      <nav className="breadcrumb" aria-label="مسار التنقل">
        <Link href="/">الرئيسية</Link> <span aria-hidden="true">/</span>{" "}
        <Link href="/products">المطبوعات</Link>{" "}
        {category && <><span aria-hidden="true">/</span> <Link href={categoryPath(category.id)}>{category.name}</Link>{" "}</>}
        <span aria-hidden="true">/</span> <span aria-current="page">{product.name}</span>
      </nav>
      {translated(product) && <Link className="text-link" lang="en" dir="ltr" href={`/en/products/${product.slug}`}>English</Link>}
      </div>
      <div className="product-layout">
        <div className="product-media"><ProductPhotos product={product} /></div>
        <div className="config">
          <div className="config-head">
            <h1 className="page-title">{product.name}</h1>
            {about && <p className="lead">{about}</p>}
            {start && (
              <p className="config-start">
                {"offer" in product && product.offer ? "" : product.saleMode === "quote" ? "يبدأ من " : "ابتداءً من "}<strong><bdi>{egp(start.price)}</bdi></strong> · {shortBasis(start.basis)}
                {product.pricedSize && <> · مقاس {product.pricedSize}</>}
                {product.sizeUnconfirmed && <> · {SIZE_NOTE}</>}
              </p>
            )}
          </div>
          <ProductConfigurator key={product.id} catalog={catalog} product={product} />
        </div>
        <ProductMotion product={product} />
      </div>
      <ProductDetailsSection product={product} />
      <OurWork proof={catalog} slug={product.slug} />
      <RelatedProducts items={related} />
    </StoreFrame>
  );
}
