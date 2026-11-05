import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { AdminPricingDataForm } from "@/components/admin-pricing-data-form";
import {
  PRICING_DATA_LABELS,
  isPricingDataKind,
} from "@/lib/pricing-admin";

export const dynamic = "force-dynamic";

export default async function AdminNewPricingDataPage({
  params,
  searchParams,
}: {
  params: Promise<{ kind: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { kind } = await params;
  if (!isPricingDataKind(kind)) notFound();
  const query = await searchParams;
  const message = Array.isArray(query.message) ? query.message[0] : query.message;

  return (
    <div className="space-y-6">
      <Link
        href={`/admin/pricing/data/${kind}`}
        className="inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-brand"
      >
        <ArrowRight className="size-4" aria-hidden />
        {PRICING_DATA_LABELS[kind]}
      </Link>

      <div>
        <h1 className="text-2xl font-semibold">
          إضافة {PRICING_DATA_LABELS[kind]}
        </h1>
        <p className="mt-1 text-sm text-ink-secondary">
          أدخل البيانات الفعلية فقط. لا تضع أسعارًا تقديرية.
        </p>
      </div>

      <AdminPricingDataForm
        kind={kind}
        row={null}
        isNew
        errorMessage={message}
      />
    </div>
  );
}
