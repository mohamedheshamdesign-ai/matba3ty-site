import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { readState } from "@/lib/storage";
import { productCatalog, publicCatalogForState } from "@/lib/pricing";
import { ProductPhotos, StoreFrame, Artwork, RelatedProducts } from "@/components/v2/storefront";
import { ProductBuilder, InquiryBuilder } from "@/components/v2/product";
import { resolvedChoices, saleModeOf } from "@/components/options";
import Link from "next/link";
import listings from "@/lib/listings.json";
import { cache } from "react";
import { description } from "@/lib/discovery";
import {productData,productInfo,translated} from '@/lib/discoverability';
import {categoryPath} from '@/lib/categories';
import {ProductDetailsSection} from "@/components/product-details";
import { WhatsAppLeadLink } from "@/components/whatsapp-lead-link";
import { APPROVED_BASES } from "@/lib/approved-prices";
const getCatalog = cache(async () => publicCatalogForState(await readState()));
// On-demand ISR: no slugs are prerendered at build time, so the build never
// needs production database secrets. The first visit generates the page and
// it refreshes at most every 60s; quote/order APIs always revalidate price
// and intake against fresh state, so a stale page can never sell wrongly.
// A ?qty= deep link is applied client-side by ProductBuilder.
export const revalidate = 60;
export const dynamicParams = true;
export function generateStaticParams() {
  return [];
}
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const catalog = await getCatalog();
  const product = [...catalog.products,...catalog.inquiries].find(item=>item.slug===slug);
  if(!product)return {title:listings.products.find(p=>`shop-${p.slug}`===slug)?.name || 'المنتج مش موجود',robots:{index:false}};
  const base = APPROVED_BASES[slug];
  const priceNote = catalog.settings.pricesVerified
    ? ''
    : base
      ? ` (سعر ${base.unitLabel} ${base.price} جنيه معتمد، والكميات الأكبر أو الإضافات سعرها مبدئي يُأكد على واتساب)`
      : ' (سعر مبدئي يُأكد على واتساب)';
  return productInfo(product,`طباعة ${product.name} في مصر من مطبعتي — اختيارات بسيطة والسعر ظاهر قبل الطلب${priceNote}. ${description(product,catalog) || product.shortDescription || ''} أكد على واتساب وهنأكد التنفيذ معاك قبل ما نبدأ.`);
}
export default async function ProductPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const fullCatalog = await getCatalog();
  const catalog = productCatalog(fullCatalog, slug);
  const product = catalog.products.find((item) => item.slug === slug);
  const inquiry = catalog.inquiries.find(item => item.slug === slug) || (!catalog.checkoutOpen && product);
  if (inquiry) {
    const hasChoices = resolvedChoices(inquiry).length > 0;
    // A detailed product shown here only because direct checkout is closed
    // must say so honestly instead of pretending it was always quote-only.
    const checkoutClosedNote = inquiry === product && saleModeOf(inquiry) === "detailed" && catalog.requestsOpen
      ? "ابعت اختياراتك على واتساب وهنأكد السعر والتنفيذ معاك هناك."
      : undefined;
    const category = catalog.categories.find((c) => c.id === inquiry.categoryId);
    return <StoreFrame catalog={catalog} hideFloating activeCategory={inquiry.categoryId}>
    <script type="application/ld+json" dangerouslySetInnerHTML={productData(inquiry,description(inquiry,catalog),false,category,catalog.settings.pricesVerified)}/>
    <nav className="breadcrumb" aria-label="مسار التنقل"><Link href="/">الرئيسية</Link> <span aria-hidden="true">/</span> <Link href="/products">المطبوعات</Link>{category && <> <span aria-hidden="true">/</span> <Link href={categoryPath(category.id)}>{category.name}</Link></>} <span aria-hidden="true">/</span> <span aria-current="page">{inquiry.name}</span></nav>
    <div className="product-layout">
      <div className="product-media"><ProductPhotos product={inquiry}/></div>
      <section className="config">
        <div className="config-head">
          <span className="eyebrow">{saleModeOf(inquiry) === "quote" ? "عرض سعر" : "سعر حسب المواصفات"}</span>
          <h1 className="page-title">{inquiry.name}</h1>
          {description(inquiry,catalog) && <p className="lead">{description(inquiry,catalog)}</p>}
        </div>
        {translated(inquiry) && <Link className="text-link" lang="en" href={`/en/products/${slug}`}>English</Link>}
        {hasChoices ? (
          <InquiryBuilder catalog={catalog} product={inquiry} note={checkoutClosedNote} />
        ) : catalog.requestsOpen ? <>
          {checkoutClosedNote && <p className="notice" role="status">{checkoutClosedNote}</p>}
          <h2>السعر بعد مراجعة التفاصيل</h2>
          <p>ابعت الاستخدام والكمية وأي مقاس أو خامة في بالك. هنراجع إمكانية التنفيذ والتكلفة والتسليم معاك. تقدر ترفق أمثلة أو تطلب مساعدة من غير ملف.</p>
          <Link href={`/quote?product=${inquiry.id}`} className="button">اطلب عرض سعر</Link>
          <details><summary>إيه اللي بيحصل بعد الإرسال؟</summary><p>هتاخد رقم خاص تراجع بيه العرض وتقدر تقبله أو ترفضه. أي طباعة محتاجة مراجعة واعتماد التصميم الأول.</p></details>
        </> : <>
          <p>ابعت طلبك على واتساب وهنأكد السعر والتنفيذ معاك هناك.</p>
          {catalog.settings.whatsapp
            ? <WhatsAppLeadLink className="button" href={`https://wa.me/${catalog.settings.whatsapp}?text=${encodeURIComponent(`أهلًا مطبعتي، عايز أطلب ${inquiry.name}.`)}`} lead={{ origin: "product", productId: inquiry.id, productName: inquiry.name }}>أكد على واتساب</WhatsAppLeadLink>
            : <Link className="button" href="/contact">تواصل مع مطبعتي</Link>}
          <Link className="text-link" href="/track">تابع طلب سابق</Link>
        </>}
      </section>
    </div>
    <ProductDetailsSection product={inquiry}/>
    <RelatedProducts catalog={catalog} product={inquiry}/>
  </StoreFrame>;
  }
  if (!product) {
    const archived = listings.products.find((p) => `shop-${p.slug}` === slug);
    if (!archived) notFound();
    return (
      <StoreFrame catalog={catalog}>
        <div className="product-layout">
          <Artwork image={archived.slug} />
          <div className="stack">
            <h1 className="page-title">{archived.name}</h1>
            <p>المنتج ده مش متاح للطلب من الموقع حاليًا، لكن تقدر تسألنا عنه على واتساب.</p>
            {catalog.settings.whatsapp
              ? <WhatsAppLeadLink className="button" href={`https://wa.me/${catalog.settings.whatsapp}?text=${encodeURIComponent(`أهلًا مطبعتي، عايز أستفسر عن ${archived.name}.`)}`} lead={{ origin: "product", productName: archived.name }}>اسأل على واتساب</WhatsAppLeadLink>
              : <Link className="button" href="/contact">تواصل مع مطبعتي</Link>}
          </div>
        </div>
      </StoreFrame>
    );
  }
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={productData(product,description(product,catalog),false,catalog.categories.find((c) => c.id === product.categoryId),catalog.settings.pricesVerified)}
      />
      <ProductBuilder key={product.id} catalog={catalog} product={product} />
    </>
  );
}
