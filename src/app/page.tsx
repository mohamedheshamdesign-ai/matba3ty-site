import { Home } from "@/components/store";
import { readState } from "@/lib/storage";
import { publicCatalog } from "@/lib/pricing";
export const dynamic = "force-dynamic";
export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string }>;
}) {
  const catalog = publicCatalog((await readState()).config);
  const { category } = await searchParams;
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
      <Home key={category || "all"} catalog={catalog} category={category} />
    </>
  );
}
