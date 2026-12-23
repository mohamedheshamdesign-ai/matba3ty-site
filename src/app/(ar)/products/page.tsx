import { listingPage, shellCatalog } from "@/lib/listing";
import { Home } from "@/components/v2/storefront";
import { readState } from "@/lib/storage";
import { publicCatalogForState } from "@/lib/pricing";
import { cache } from "react";
import type { Metadata } from "next";
import { pageInfo, previewOnly } from "@/lib/discoverability";
import { sectors } from "@/lib/categories";

const getCatalog = cache(async () => publicCatalogForState(await readState()));
type Props = { searchParams: Promise<{ q?: string; sector?: string; category?: string }> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const query = await searchParams;
  const filtered = Boolean(query.q || query.sector || query.category);
  const base = pageInfo(
    "/products",
    "كل المطبوعات في مصر — اطلب على واتساب",
    "تصفح كل مطبوعات مطبعتي في مصر: كروت وفلايرات واستيكر وتغليف ودعاية. اختيارات بسيطة والسعر ظاهر قبل الطلب، والتأكيد على واتساب.",
  );
  return {
    ...base,
    robots: previewOnly || filtered ? { index: false } : undefined,
  };
}

// Dynamic: reads searchParams (search / sector / category filters).
export const dynamic = "force-dynamic";

export default async function ProductsPage({ searchParams }: Props) {
  const [catalog, query] = await Promise.all([getCatalog(), searchParams]);
  const sector = sectors.some((item) => item.id === query.sector) ? query.sector : undefined;
  const category = catalog.categories.some((item) => item.id === query.category)
    ? query.category
    : undefined;
  const q = typeof query.q === "string" ? query.q.slice(0, 80) : "";
  return (
    <Home
      key={`${category}:${sector}:${q}`}
      catalog={shellCatalog(catalog)}
      category={category}
      sector={sector}
      query={q}
      allProducts
      initial={listingPage(catalog, { q: q || undefined, category, sector })}
    />
  );
}
