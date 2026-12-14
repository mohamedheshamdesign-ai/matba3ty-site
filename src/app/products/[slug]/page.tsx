import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { readState } from "@/lib/storage";
import { publicCatalog } from "@/lib/pricing";
import { ProductBuilder, StoreFrame, Artwork } from "@/components/store";
import Link from "next/link";
import listings from "@/lib/listings.json";
export const dynamic = "force-dynamic";
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const product = (await readState()).config.products.find(
    (item) => item.slug === slug && item.active,
  );
  return {
    title:
      product?.name ||
      listings.products.find((p) => `shop-${p.slug}` === slug)?.name ||
      "المنتج مش موجود",
    description: product?.description || product?.name,
  };
}
export default async function ProductPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const catalog = publicCatalog((await readState()).config);
  const product = catalog.products.find((item) => item.slug === slug);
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
