import { listingPage, shellCatalog } from "@/lib/listing";
import { Home } from "@/components/v2/storefront";
import { LandingAdvice } from "@/components/landing-advice";
import { readState } from "@/lib/storage";
import { publicCatalogForState } from "@/lib/pricing";
import { cache } from "react";
import type { Metadata } from "next";
import { faqData, indexedSector, pageInfo, previewOnly, site, snippet, structured } from "@/lib/discoverability";
import { approvedRange, landingFor, sectorPath } from "@/lib/landing-pages";
import { sectors } from "@/lib/categories";

const getCatalog = cache(async () => publicCatalogForState(await readState()));
type Query = Record<string, string | string[] | undefined>;
type Props = { searchParams: Promise<Query> };

/** The kind of business this address is about, when it asks for nothing else.
 * Ad and sharing marks in the address do not change what the page shows. */
const FILTERS = ["q", "category", "mode", "sort", "days", "quantity"];
const sectorOf = (query: Query) => sectors.find((item) => item.id === query.sector);
const plain = (query: Query) => !FILTERS.some((name) => query[name]);

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const [catalog, query] = await Promise.all([getCatalog(), searchParams]);
  const sector = sectorOf(query), products = [...catalog.products, ...catalog.inquiries];
  if (sector && plain(query) && indexedSector(sector.id, products)) {
    const names = products.filter((item) => sector.productIds.includes(item.id)).slice(0, 3).map((item) => item.name).join("، ");
    return {
      ...pageInfo(sectorPath(sector.id), SECTOR_TITLES[sector.id] ?? `مطبوعات ${sector.name}`,
        snippet(`${sector.description} ${names} وغيرهم. اعرف تبدأ بإيه، وشوف السعر قبل الطلب، والتأكيد على واتساب.`)),
      robots: previewOnly ? { index: false } : undefined,
    };
  }
  const base = pageInfo(
    "/products",
    "كل المطبوعات في مصر — اطلب على واتساب",
    "تصفح كل مطبوعات مطبعتي في مصر: كروت وفلايرات واستيكر وتغليف ودعاية. اختيارات بسيطة والسعر ظاهر قبل الطلب، والتأكيد على واتساب.",
  );
  return {
    ...base,
    robots: previewOnly || query.sector || !plain(query) ? { index: false } : undefined,
  };
}
const SECTOR_TITLES: Record<string, string> = {
  companies: "مطبوعات الشركات والمكاتب في مصر",
  restaurants: "مطبوعات المطاعم والكافيهات في مصر",
  medical: "مطبوعات العيادات والدكاترة في مصر",
  exhibitions: "مطبوعات المعارض والدعاية في مصر",
};

// Dynamic: reads searchParams (search / sector / category filters).
export const dynamic = "force-dynamic";

export default async function ProductsPage({ searchParams }: Props) {
  const [catalog, query] = await Promise.all([getCatalog(), searchParams]);
  const found = sectorOf(query), sector = found?.id;
  const category = catalog.categories.find((item) => item.id === query.category)?.id;
  const q = typeof query.q === "string" ? query.q.slice(0, 80) : "";
  const landing = plain(query) ? landingFor(undefined, sector) : undefined;
  const products = found ? [...catalog.products, ...catalog.inquiries].filter((item) => found.productIds.includes(item.id)) : [];
  return (
    <>
      {found && landing && <script type="application/ld+json" dangerouslySetInnerHTML={structured({
        "@context": "https://schema.org",
        "@graph": [
          { "@type": "CollectionPage", name: found.name, description: found.description, url: new URL(sectorPath(found.id), site).href },
          { "@type": "BreadcrumbList", itemListElement: [
            { "@type": "ListItem", position: 1, name: "المطبوعات", item: new URL("/products", site).href },
            { "@type": "ListItem", position: 2, name: found.name, item: new URL(sectorPath(found.id), site).href },
          ] },
          ...faqData(landing.faqs),
        ],
      })} />}
      <Home
        key={`${category}:${sector}:${q}`}
        catalog={shellCatalog(catalog)}
        category={category}
        sector={sector}
        query={q}
        allProducts
        initial={listingPage(catalog, { q: q || undefined, category, sector })}
        advice={landing && <LandingAdvice landing={landing} range={approvedRange(products)} />}
      />
    </>
  );
}
