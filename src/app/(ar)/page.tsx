import { socialPages } from "@/lib/social";
import { homeSlice, listingPage, shellCatalog } from "@/lib/listing";
import { Home } from "@/components/v2/storefront";
import { readState } from "@/lib/storage";
import { publicCatalogForState } from "@/lib/pricing";
import { cache } from "react";
import type { Metadata } from "next";
import {homeLanguages,pageInfo,previewOnly,site,structured} from '@/lib/discoverability';
import {imagePath} from '@/lib/product-image';
import {homeFaqSchema} from '@/lib/home-faq';
import {anchorBases} from '@/lib/approved-prices';
import { siteVerification } from '@/components/root-document';
const getState = cache(readState);
const getCatalog = cache(async () => publicCatalogForState(await getState()));
type Props = { searchParams: Promise<{ category?: string; q?: string }> };
export async function generateMetadata({
  searchParams,
}: Props): Promise<Metadata> {
  const [catalog, query] = await Promise.all([getCatalog(), searchParams]);
  const category = catalog.categories.find((c) => c.id === query.category && [...catalog.products,...catalog.inquiries].some(p=>p.categoryId===c.id||p.otherCategories.includes(c.id)));
  const path = category ? `/categories/${category.id}` : '/';
  const title = category?.name || 'مطبوعات شغلك من مكان واحد';
  const description = category ? `مطبوعات ${category.name} — ${[...catalog.products,...catalog.inquiries].filter(p=>p.categoryId===category.id||p.otherCategories.includes(category.id)).slice(0,3).map(p=>p.name).join('، ')}. قارن المنتجات وراجع طريقة التسعير لكل اختيار.` : catalog.settings.description || `اكتشف مطبوعات ${catalog.settings.shopName} واطلب عرض سعر حسب مواصفاتك.`;
  const hero=catalog.settings.home?.heroImage;
  const base=pageInfo(path,title,description);
  return {
    ...base,
    verification: siteVerification((await getState()).tracking),
    title: category ? title : { absolute: 'مطبعتي | مطبعة أونلاين في مصر — مطبوعات شغلك من مكان واحد' },
    alternates: category ? base.alternates : { canonical: '/', languages: homeLanguages },
    openGraph: { ...base.openGraph, title: category ? `${title} | مطبعتي` : 'مطبعتي | مطبعة أونلاين في مصر — مطبوعات شغلك من مكان واحد', images: hero ? [imagePath(hero)] : base.openGraph?.images },
    robots: previewOnly || catalog.demo || 'q' in query || ('category' in query && !category) ? { index: false } : undefined,
  };
}
// Home stays dynamic: it reads searchParams and build-time prerendering
// would need hosted-mode credentials (FE-02 ISR applies to category and
// product pages, which generate on demand).
export const dynamic = "force-dynamic";
export default async function HomePage({ searchParams }: Props) {
  const [catalog, query] = await Promise.all([getCatalog(), searchParams]);
  const category = catalog.categories.find((c) => c.id === query.category)?.id;
  const q = typeof query.q === "string" ? query.q.slice(0, 80) : "";
  return (
    <>
      {!category && !q && <script
        type="application/ld+json"
        dangerouslySetInnerHTML={structured({'@context':'https://schema.org','@graph':[
          {'@type':'OnlineStore','@id':`${site.origin}/#organization`,name:'مطبعتي',alternateName:['Matba3ty','Matba3ty Printing','مطبعتي للطباعة'],url:site.origin,logo:`${site.origin}/shop/logo-dark.svg`,image:`${site.origin}/opengraph-image`,description:catalog.settings.description||undefined,areaServed:'EG',sameAs:socialPages.map((page) => page.url),contactPoint:catalog.settings.whatsapp?{'@type':'ContactPoint',contactType:'customer service',telephone:`+${catalog.settings.whatsapp}`,url:`https://wa.me/${catalog.settings.whatsapp}`,availableLanguage:['ar','en']}:undefined},
          {'@type':'WebSite','@id':`${site.origin}/#website`,name:'مطبعتي',alternateName:['Matba3ty','Matba3ty Printing','مطبعتي للطباعة'],url:site.origin,inLanguage:['ar-EG','en-EG'],publisher:{'@id':`${site.origin}/#organization`},potentialAction:{'@type':'SearchAction',target:{'@type':'EntryPoint',urlTemplate:`${site.origin}/products?q={search_term_string}`},'query-input':'required name=search_term_string'}},
          ...(catalog.settings.home?.hidden.includes('faq') ? [] : [homeFaqSchema(catalog.settings.home?.faq, anchorBases([...catalog.products, ...catalog.inquiries], catalog.categories, catalog.settings.pricesVerified), catalog.settings.paymentNote)]),
        ]})}
      />}
      <Home
        key={`${category}:${q}`}
        catalog={shellCatalog(catalog)}
        category={category}
        query={q}
        slice={homeSlice(catalog)}
        initial={listingPage(catalog, { q: q || undefined, category })}
      />
    </>
  );
}
