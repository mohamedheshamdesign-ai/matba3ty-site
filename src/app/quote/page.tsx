import { readState } from "@/lib/storage";
import { publicCatalog } from "@/lib/pricing";
import { QuoteRequest } from "@/components/quote-request";
import { quoteFields } from "@/lib/quote-handoff";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "طلب عرض سعر للطباعة",
  description:
    "اطلب تسعير مواصفات خاصة أو أكتر من منتج، وتابع الرد برقم العرض.",
  alternates: { canonical: "/quote" },
};

export default async function QuotePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [state, query] = await Promise.all([readState(), searchParams]);
  const catalog = publicCatalog(state.config);
  const product = [...catalog.products, ...catalog.inquiries].find(
    (p) => p.id === query.product,
  );
  const fields = quoteFields(catalog, query);
  return (
    <QuoteRequest
      key={JSON.stringify([product?.id, fields])}
      fields={fields}
      catalog={catalog}
      initial={product?.id ?? ""}
    />
  );
}
