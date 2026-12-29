import { readState } from "@/lib/storage";
import { publicCatalogForState } from "@/lib/pricing";
import { quoteFormCatalog } from "@/lib/listing";
import { QuoteRequest } from "@/components/quote-request";
import { quoteFields } from "@/lib/quote-handoff";

export const dynamic = "force-dynamic";
import {pageInfo,previewOnly} from '@/lib/discoverability';
export async function generateMetadata({searchParams}:{searchParams:Promise<Record<string, unknown>>}) {
  const prefilled=Object.keys(await searchParams).length>0;
  return {...pageInfo('/quote','طلب عرض سعر للطباعة','عندك مقاس أو خامة أو كمية خاصة؟ اكتب اللي محتاجه لمنتج أو أكتر، حتى من غير تصميم، وتابع الرد وعرض السعر برقم الطلب.'),robots:prefilled || previewOnly ? {index:false} : undefined};
}

export default async function QuotePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [state, query] = await Promise.all([readState(), searchParams]);
  const catalog = publicCatalogForState(state);
  const product = [...catalog.products, ...catalog.inquiries].find(
    (p) => p.id === query.product,
  );
  const fields = quoteFields(catalog, query);
  return (
    <QuoteRequest
      key={JSON.stringify([product?.id, fields])}
      fields={fields}
      catalog={quoteFormCatalog(catalog)}
      initial={product?.id ?? ""}
    />
  );
}
