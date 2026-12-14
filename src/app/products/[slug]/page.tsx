import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { readState } from "@/lib/storage";
import { publicCatalog } from "@/lib/pricing";
import { ProductBuilder, StoreFrame, Artwork } from "@/components/store";
import Link from "next/link";
import listings from "@/lib/listings.json";
import { cache } from "react";
import { uses } from "@/lib/discovery";
const getCatalog = cache(async () => publicCatalog((await readState()).config));
export const dynamic = "force-dynamic";
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const catalog = await getCatalog();
  const product = [...catalog.products,...catalog.inquiries].find(item=>item.slug===slug);
  return {
    title:
      product?.name ||
      listings.products.find((p) => `shop-${p.slug}` === slug)?.name ||
      "المنتج مش موجود",
    description: product?.description || (product && uses[product.id]) || product?.name,
    alternates: {canonical: `/products/${slug}`},
    robots: !product || catalog.demo ? {index:false} : undefined,
    openGraph: product ? {title: product.name, locale:"ar_EG",images:product.image ? [`/shop/${product.image}.webp`] : []} : undefined,
  };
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
  if (inquiry) return <StoreFrame catalog={catalog}>
    <div className="breadcrumb"><Link href="/#products">المطبوعات</Link> / {inquiry.name}</div>
    <div className="grid two product-detail">
      <Artwork eager kind={inquiry.artwork} image={inquiry.image} alt={inquiry.name}/>
      <section className="stack">
        <h1 className="page-title">{inquiry.name}</h1>
        <p>{inquiry.description || uses[inquiry.id]}</p>
        <h2>السعر بعد مراجعة التفاصيل</h2>
        <p>ابعت الاستخدام والكمية وأي مقاس أو خامة في بالك. هنراجع إمكانية التنفيذ والتكلفة والتسليم معاك. تقدر ترفق أمثلة أو تطلب مساعدة من غير ملف.</p>
        <Link href={`/quote?product=${inquiry.id}`} className="button">اطلب عرض سعر</Link>
        <details><summary>إيه اللي بيحصل بعد الإرسال؟</summary><p>هتاخد رقم خاص تراجع بيه العرض وتقدر تقبله أو ترفضه. أي طباعة محتاجة مراجعة واعتماد التصميم الأول.</p></details>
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
            <p>الطلب أونلاين للمنتج ده غير متاح حاليًا.</p>
            <Link className="button" href="/contact">
              استفسر عن المنتج
            </Link>
          </div>
        </div>
      </StoreFrame>
    );
  }
  const schema = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.description || product.name,
    sku: product.id,
    image:
      product.image && process.env.SITE_URL
        ? new URL(`/shop/${product.image}.webp`, process.env.SITE_URL).href
        : undefined,
  };
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(schema).replace(/</g, "\\u003c"),
        }}
      />
      <ProductBuilder key={product.id} catalog={catalog} product={product} />
    </>
  );
}
