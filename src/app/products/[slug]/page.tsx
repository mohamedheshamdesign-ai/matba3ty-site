import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { readState } from "@/lib/storage";
import { publicCatalogForState } from "@/lib/pricing";
import { ProductBuilder, InquiryBuilder, ProductPhotos, StoreFrame, Artwork } from "@/components/store";
import { resolvedChoices, saleModeOf } from "@/components/options";
import Link from "next/link";
import listings from "@/lib/listings.json";
import { cache } from "react";
import { description } from "@/lib/discovery";
import {productData,productInfo,translated} from '@/lib/discoverability';
import {categoryPath} from '@/lib/categories';
import {ProductDetailsSection} from "@/components/product-details";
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
  const direct=catalog.checkoutOpen && catalog.products.some(p=>p.id===product.id) && saleModeOf(product)!=="quote";
  return productInfo(product,`${product.name} — ${description(product,catalog) || product.shortDescription || ''} ${!catalog.requestsOpen?'المنتجات متاحة للتصفح واستقبال الطلبات متوقف مؤقتًا.':direct?'اختار المواصفات وشوف السعر بالجنيه.':'اطلب عرض سعر حسب الكمية والمواصفات.'}`);
}
export default async function ProductPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const catalog = await getCatalog();
  const product = catalog.products.find((item) => item.slug === slug);
  const inquiry = catalog.inquiries.find(item => item.slug === slug) || (!catalog.checkoutOpen && product);
  if (inquiry) {
    const hasChoices = resolvedChoices(inquiry).length > 0;
    // A detailed product shown here only because direct checkout is closed
    // must say so honestly instead of pretending it was always quote-only.
    const checkoutClosedNote = inquiry === product && saleModeOf(inquiry) === "detailed" && catalog.requestsOpen
      ? "الطلب المباشر متوقف مؤقتًا دلوقتي، فابعت اختياراتك كطلب عرض سعر وهنأكد السعر معاك على واتساب."
      : undefined;
    const category = catalog.categories.find((c) => c.id === inquiry.categoryId);
    return <StoreFrame catalog={catalog}>
    <script type="application/ld+json" dangerouslySetInnerHTML={productData(inquiry,description(inquiry,catalog),false,category)}/>
    <div className="breadcrumb"><Link href="/">الرئيسية</Link> / <Link href="/#products">المطبوعات</Link>{category && <> / <Link href={categoryPath(category.id)}>{category.name}</Link></>} / {inquiry.name}</div>
    <div className="grid two product-detail">
      <div><ProductPhotos product={inquiry}/></div>
      <section className="stack">
        <h1 className="page-title">{inquiry.name}</h1>
        {description(inquiry,catalog) && <p>{description(inquiry,catalog)}</p>}
        {translated(inquiry) && <Link className="text-link" lang="en" href={`/en/products/${slug}`}>English</Link>}
        {hasChoices ? (
          <InquiryBuilder catalog={catalog} product={inquiry} note={checkoutClosedNote} />
        ) : catalog.requestsOpen ? <>
          {checkoutClosedNote && <p className="notice" role="status">{checkoutClosedNote}</p>}
          <h2>السعر بعد مراجعة التفاصيل</h2>
          <p>ابعت الاستخدام والكمية وأي مقاس أو خامة في بالك. هنراجع إمكانية التنفيذ والتكلفة والتسليم معاك. تقدر ترفق أمثلة أو تطلب مساعدة من غير ملف.</p>
          <Link href={`/quote?product=${inquiry.id}`} className="button">اطلب عرض سعر</Link>
          <details><summary>إيه اللي بيحصل بعد الإرسال؟</summary><p>هتاخد رقم خاص تراجع بيه العرض وتقدر تقبله أو ترفضه. أي طباعة محتاجة مراجعة واعتماد التصميم الأول.</p></details>
        </> : <p className="notice stack" role="status">
          <span>استقبال طلبات الطباعة متوقف مؤقتًا. تقدر تكمّل تصفح المنتجات وترجع لما الطلبات تفتح.</span>
          <Link className="button secondary" href="/#products">تصفح المنتجات</Link>
          <Link className="text-link" href="/track">تابع طلب سابق</Link>
        </p>}
      </section>
    </div>
    <ProductDetailsSection product={inquiry}/>
  </StoreFrame>;
  }
  if (!product) {
    const archived = listings.products.find((p) => `shop-${p.slug}` === slug);
    if (!archived) notFound();
    return (
      <StoreFrame catalog={catalog}>
        <div className="grid two">
          <Artwork image={archived.slug} />
          <div className="stack">
            <h1 className="page-title">{archived.name}</h1>
            <p>الطلب أونلاين للمنتج ده غير متاح حاليًا.{!catalog.requestsOpen && " واستقبال طلبات الطباعة متوقف مؤقتًا."}</p>
            <Link className="button secondary" href="/#products">
              تصفح المنتجات
            </Link>
            {catalog.requestsOpen && <Link className="text-link" href="/contact">استفسر عن المنتج</Link>}
          </div>
        </div>
      </StoreFrame>
    );
  }
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={productData(product,description(product,catalog),false,catalog.categories.find((c) => c.id === product.categoryId))}
      />
      <ProductBuilder key={product.id} catalog={catalog} product={product} />
    </>
  );
}
