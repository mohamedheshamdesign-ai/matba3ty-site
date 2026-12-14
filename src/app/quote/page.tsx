import { readState } from "@/lib/storage";
import { publicCatalog } from "@/lib/pricing";
import { QuoteRequest } from "@/components/quote-request";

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
  searchParams: Promise<{ product?: string }>;
}) {
  const [state, query] = await Promise.all([readState(), searchParams]);
  const catalog = publicCatalog(state.config);
  const product = [...catalog.products, ...catalog.inquiries].find(
    (p) => p.id === query.product,
  );
  return (
    <QuoteRequest
      key={product?.id}
      catalog={catalog}
      initial={product?.id ?? ""}
    />
  );
}
