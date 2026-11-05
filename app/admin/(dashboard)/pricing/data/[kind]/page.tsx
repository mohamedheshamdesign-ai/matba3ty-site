import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Plus } from "lucide-react";
import {
  PRICING_DATA_LABELS,
  isPricingDataKind,
  listPricingData,
} from "@/lib/pricing-admin";

export const dynamic = "force-dynamic";

const DESCRIPTIONS: Record<string, string> = {
  papers:
    "أسعار الورق بأنواعه ووحدات الشراء. كل تعديل سعر يُضاف بتاريخ سريان ولا يغيّر الأسعار القديمة.",
  machines:
    "قواعد الزنكات والطباعة لكل ماكينة. تُستخدم في قواعد التسعير التفصيلية.",
  finishing:
    "التشطيبات مثل السلوفان والتغليف والقص، بأسعارها أو شرائحها.",
  tables:
    "جداول أسعار جاهزة تربط الكمية بسعر ثابت أو سعر للوحدة.",
  rounding:
    "سياسات تقريب السعر النهائي للجنيه أو لأقرب فئة.",
};

const ERROR_MESSAGES: Record<string, string> = {
  missing: "العنصر المطلوب غير موجود. ربما تم حذفه أو أن الرابط غير صحيح.",
};

export default async function AdminPricingDataListPage({
  params,
  searchParams,
}: {
  params: Promise<{ kind: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { kind } = await params;
  if (!isPricingDataKind(kind)) notFound();
  const query = await searchParams;
  const error = Array.isArray(query.error) ? query.error[0] : query.error;
  const rows = listPricingData(kind);
  const label = PRICING_DATA_LABELS[kind];

  return (
    <div className="space-y-6">
      <Link
        href="/admin/pricing/data"
        className="inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-brand"
      >
        <ArrowRight className="size-4" aria-hidden />
        كل بيانات التسعير
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{label}</h1>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-ink-secondary">
            {DESCRIPTIONS[kind]}
          </p>
        </div>
        <Link href={`/admin/pricing/data/${kind}/new`} className="btn-primary text-sm">
          <Plus className="size-4" aria-hidden />
          إضافة جديد
        </Link>
      </div>

      {error && ERROR_MESSAGES[error] && (
        <p className="rounded-md border border-danger/20 bg-danger/5 p-3 text-sm text-danger">
          {ERROR_MESSAGES[error]}
        </p>
      )}

      {rows.length === 0 ? (
        <div className="card p-8 text-center text-sm text-ink-muted">
          لا توجد بيانات بعد. أضف العنصر الأول.
        </div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[36rem] text-sm">
            <thead className="border-b border-line bg-surface-muted text-right text-xs text-ink-muted">
              <tr>
                <th className="px-4 py-3 font-medium">الاسم</th>
                <th className="px-4 py-3 font-medium">ملخص</th>
                <th className="px-4 py-3 font-medium">الحالة</th>
                <th className="px-4 py-3 font-medium">آخر تحديث</th>
                <th className="px-4 py-3 font-medium" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((row) => (
                <tr key={row.id} className="hover:bg-surface-muted/60">
                  <td className="px-4 py-3">
                    <p className="font-medium text-ink">{row.name}</p>
                    <code dir="ltr" className="text-[11px] text-ink-muted">
                      {row.id}
                    </code>
                  </td>
                  <td className="px-4 py-3 text-ink-secondary">{row.summary}</td>
                  <td className="px-4 py-3">
                    <span className="flex flex-wrap gap-1">
                      <span className={`badge ${row.active ? "badge-strong" : ""}`}>
                        {row.active ? "مفعّل" : "موقوف"}
                      </span>
                      {row.isSample && <span className="badge">بيانات تجريبية</span>}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-ink-muted">
                    {new Intl.DateTimeFormat("ar-EG", {
                      dateStyle: "medium",
                    }).format(new Date(row.updatedAt))}
                  </td>
                  <td className="px-4 py-3 text-left">
                    <Link
                      href={`/admin/pricing/data/${kind}/${row.id}`}
                      className="text-sm font-medium text-brand hover:underline"
                    >
                      تعديل
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
