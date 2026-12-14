import { Home } from "@/components/store";
import { readState } from "@/lib/storage";
import { publicCatalog } from "@/lib/pricing";
import { cache } from "react";
import type { Metadata } from "next";
const getCatalog = cache(async () => publicCatalog((await readState()).config));
type Props = { searchParams: Promise<{ category?: string; q?: string }> };
export async function generateMetadata({
  searchParams,
}: Props): Promise<Metadata> {
  const [catalog, query] = await Promise.all([getCatalog(), searchParams]);
  const category = catalog.categories.find((c) => c.id === query.category);
  return {
    title: category?.name || catalog.settings.headline,
    description: category?.description || catalog.settings.description,
    alternates: { canonical: category ? `/?category=${category.id}` : "/" },
    robots: query.q || catalog.demo ? { index: false } : undefined,
    openGraph: {
      title: category?.name || catalog.settings.headline,
      locale: "ar_EG",
      images: ["/shop/printing-presentation-folders.webp"],
    },
  };
}
export const dynamic = "force-dynamic";
export default async function HomePage({ searchParams }: Props) {
  const [catalog, query] = await Promise.all([getCatalog(), searchParams]);
  const category = catalog.categories.find((c) => c.id === query.category)?.id;
  const q = typeof query.q === "string" ? query.q.slice(0, 80) : "";
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "Store",
            name: catalog.settings.shopName,
            description: catalog.settings.description,
            url: process.env.SITE_URL || undefined,
            currenciesAccepted: "EGP",
          }).replace(/</g, "\\u003c"),
        }}
      />
      <Home
        key={`${category}:${q}`}
        catalog={catalog}
        category={category}
        query={q}
      />
    </>
  );
}
