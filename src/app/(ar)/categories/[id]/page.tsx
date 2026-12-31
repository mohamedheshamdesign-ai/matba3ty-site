import { listingPage, shellCatalog } from "@/lib/listing";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { cache } from "react";
import { Home } from "@/components/v2/storefront";
import { readFreshState } from "@/lib/storage";
import { publicCatalogForState } from "@/lib/pricing";
import { LandingAdvice } from "@/components/landing-advice";
import { categoryPath, inCategory, OFFERS_CATEGORY } from "@/lib/categories";
import { approvedRange, landingFor } from "@/lib/landing-pages";
import { faqData, pageInfo, previewOnly, snippet, structured, site } from "@/lib/discoverability";

const getCatalog = cache(async () => publicCatalogForState(await readFreshState()));
// ISR 60s (FE-02): catalog changes appear within a minute; quote/order
// APIs always re-price against fresh state.
export const revalidate = 60;
export const dynamicParams = true;
export function generateStaticParams() {
  return [];
}

async function categoryFor(id: string) {
  const catalog = await getCatalog();
  const items = [...catalog.products, ...catalog.inquiries];
  const category = catalog.categories.find(
    (item) => item.id === id && items.some((p) => inCategory(p, item.id)),
  );
  return { catalog, category, items };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const { category, items } = await categoryFor(id);
  if (!category) return { title: "التصنيف مش موجود", robots: { index: false } };
  const names = items
    .filter((p) => inCategory(p, category.id))
    .slice(0, 3)
    .map((p) => p.name)
    .join("، ");
  const baseTitle = category.seoTitle || (category.id === OFFERS_CATEGORY ? `${category.name} على الطباعة` : category.name.includes('طباعة') ? category.name : `طباعة ${category.name}`);
  // The layout adds «| مطبعتي»; a title past about 60 letters gets cut.
  const place = baseTitle.includes('في مصر') ? baseTitle : `${baseTitle} في مصر`;
  const title = place.length <= 34 ? `${place} — اطلب على واتساب` : place;
  const description = snippet(
    category.seoDescription ||
    `${baseTitle} في مصر من مطبعتي — ${names}. اختيارات بسيطة والسعر ظاهر قبل الطلب، والتأكيد النهائي على واتساب قبل التنفيذ.`);
  const base = pageInfo(categoryPath(category.id), title, description);
  return {
    ...base,
    title,
    openGraph: { ...base.openGraph, title: `${title} | مطبعتي` },
    robots: previewOnly ? { index: false } : undefined,
  };
}

export default async function CategoryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { catalog, category, items } = await categoryFor(id);
  if (!category) notFound();
  const products = items.filter((p) => inCategory(p, category.id));
  const landing = landingFor(category.id);
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={structured({
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "CollectionPage",
              name: category.name,
              description: category.description || undefined,
              url: new URL(categoryPath(category.id), site).href,
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: "المطبوعات", item: site.origin },
                {
                  "@type": "ListItem",
                  position: 2,
                  name: category.name,
                  item: new URL(categoryPath(category.id), site).href,
                },
              ],
            },
            {
              "@type": "ItemList",
              itemListElement: products.map((product, index) => ({
                "@type": "ListItem",
                position: index + 1,
                name: product.name,
                url: new URL(`/products/${product.slug}`, site).href,
              })),
            },
            ...faqData(landing?.faqs),
          ],
        })}
      />
      <Home
        catalog={shellCatalog(catalog)}
        category={category.id}
        query=""
        initial={listingPage(catalog, { category: category.id })}
        advice={landing && <LandingAdvice landing={landing} range={approvedRange(products)} />}
      />
    </>
  );
}
