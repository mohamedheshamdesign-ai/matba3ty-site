import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { readState } from "@/lib/storage";
import { publicCatalogForState } from "@/lib/pricing";
import { ProductBuilder, ProductPhotos, StoreFrame, Artwork } from "@/components/store";
import Link from "next/link";
import listings from "@/lib/listings.json";
import { cache } from "react";
import { description, searchQuantity } from "@/lib/discovery";
import {productData,productInfo,translated} from '@/lib/discoverability';
const getCatalog = cache(async () => publicCatalogForState(await readState()));
export const dynamic = "force-dynamic";
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const catalog = await getCatalog();
  const product = [...catalog.products,...catalog.inquiries].find(item=>item.slug===slug);
  if(!product)return {title:listings.products.find(p=>`shop-${p.slug}`===slug)?.name || 'المنتج مش موجود',robots:{index:false}};
  const direct=catalog.checkoutOpen && catalog.products.some(p=>p.id===product.id);
  return productInfo(product,`${product.name} — ${description(product,catalog) || product.shortDescription || ''} ${!catalog.requestsOpen?'المنتجات متاحة للتصفح واستقبال الطلبات متوقف مؤقتًا.':direct?'اختار المواصفات وشوف السعر بالجنيه.':'اطلب عرض سعر حسب الكمية والمواصفات.'}`);
}
export default async function ProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ qty?: string | string[] }>;
}) {
  const { slug } = await params;
  const catalog = await getCatalog();
  const product = catalog.products.find((item) => item.slug === slug);
  const inquiry = catalog.inquiries.find(item => item.slug === slug) || (!catalog.checkoutOpen && product);
  if (inquiry) return <StoreFrame catalog={catalog}>
    <script type="application/ld+json" dangerouslySetInnerHTML={productData(inquiry,description(inquiry,catalog))}/>
    <div className="breadcrumb"><Link href="/#products">المطبوعات</Link> / {inquiry.name}</div>
    <div className="grid two product-detail">
      <div><ProductPhotos product={inquiry}/></div>
      <section className="stack">
        <h1 className="page-title">{inquiry.name}</h1>
        {description(inquiry,catalog) && <p>{description(inquiry,catalog)}</p>}
        {translated(inquiry) && <Link className="text-link" lang="en" href={`/en/products/${slug}`}>English</Link>}
        {catalog.requestsOpen ? <>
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
  </StoreFrame>;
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
  const { qty } = await searchParams;
  const quantity = typeof qty === 'string' && /^\d+$/.test(qty) ? searchQuantity(qty, product) : undefined;
  return (
    <>
      {qty !== undefined && !quantity && <p className="notice" role="status">الكمية المطلوبة مش متاحة. راجع الكمية قبل رفع التصميم.</p>}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={productData(product,description(product,catalog))}
      />
      <ProductBuilder key={`${product.id}:${quantity ?? ''}`} catalog={catalog} product={product} quantity={quantity} />
    </>
  );
}
