import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, ArrowRight, Plus } from "lucide-react";
import { AdminPricingDataForm } from "@/components/admin-pricing-data-form";
import { addPaperPriceAction } from "../../actions";
import {
  PRICING_DATA_LABELS,
  countActivePublishedRulesUsing,
  getPricingData,
  isPricingDataKind,
  listPaperPrices,
} from "@/lib/pricing-admin";

export const dynamic = "force-dynamic";

const SAVED_MESSAGES: Record<string, string> = {
  "1": "تم الحفظ. الحسابات الجديدة ستستخدم البيانات المحدثة.",
  price: "تمت إضافة السعر. سيُستخدم بدءًا من تاريخ السريان المحدد.",
};

export default async function AdminEditPricingDataPage({
  params,
  searchParams,
}: {
  params: Promise<{ kind: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { kind, id } = await params;
  if (!isPricingDataKind(kind)) notFound();
  const row = getPricingData(kind, id);
  if (!row) notFound();

  const query = await searchParams;
  const saved = Array.isArray(query.saved) ? query.saved[0] : query.saved;
  const error = Array.isArray(query.error) ? query.error[0] : query.error;
  const message = Array.isArray(query.message) ? query.message[0] : query.message;
  const usedBy = countActivePublishedRulesUsing(kind, id);
  const isSample = Boolean(Number((row as Record<string, unknown>).is_sample ?? 0));
  const prices = kind === "papers" ? listPaperPrices(id) : [];
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-6">
      <Link
        href={`/admin/pricing/data/${kind}`}
        className="inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-brand"
      >
        <ArrowRight className="size-4" aria-hidden />
        {PRICING_DATA_LABELS[kind]}
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">
            {String((row as Record<string, unknown>).name ?? "")}
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            {PRICING_DATA_LABELS[kind]}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isSample && <span className="badge">بيانات تجريبية</span>}
          <span className="badge">
            {usedBy > 0
              ? `مستخدم في ${usedBy} قاعدة منشورة`
              : "غير مستخدم في قواعد منشورة"}
          </span>
        </div>
      </div>

      {usedBy > 0 && (
        <p className="flex items-start gap-2 rounded-md border border-accent-gold/30 bg-accent-gold/5 p-3 text-sm text-ink-secondary">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-accent-gold" aria-hidden />
          هذا العنصر مستخدم في قواعد منشورة. تعديل السعر أو الإيقاف سيغيّر
          الأسعار الجديدة فورًا. الطلبات القديمة تحتفظ بلقطة سعرها.
        </p>
      )}

      <AdminPricingDataForm
        kind={kind}
        row={row as unknown as Record<string, unknown>}
        isNew={false}
        savedMessage={saved ? SAVED_MESSAGES[saved] : undefined}
        errorMessage={error ? message || "تعذر الحفظ. راجع البيانات." : undefined}
      />

      {kind === "papers" && (
        <section className="card p-5">
          <h2 className="text-base font-semibold">أسعار الورق</h2>
          <p className="mt-1 text-xs leading-6 text-ink-muted">
            كل سعر يُحفظ بتاريخ سريان. لا يُعدّل السعر القديم؛ أضف سعرًا جديدًا
            عند تغيّر التكلفة. الحساب يستخدم السعر الساري في تاريخ الطلب.
          </p>

          <form
            action={addPaperPriceAction}
            className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
          >
            <input type="hidden" name="paper_id" value={id} />
            <div>
              <label htmlFor="new-price" className="label">
                السعر لكل وحدة شراء *
              </label>
              <input
                id="new-price"
                name="price"
                type="number"
                min="0.0001"
                step="0.01"
                className="field"
                required
                dir="ltr"
              />
            </div>
            <div>
              <label htmlFor="new-effective" className="label">
                تاريخ السريان *
              </label>
              <input
                id="new-effective"
                name="effective_from"
                type="date"
                className="field"
                defaultValue={today}
                required
                dir="ltr"
              />
            </div>
            <button type="submit" className="btn-primary text-sm">
              <Plus className="size-4" aria-hidden />
              إضافة سعر
            </button>
          </form>

          {prices.length === 0 ? (
            <p className="mt-4 rounded-md border border-line bg-surface-muted p-3 text-sm text-ink-muted">
              لا يوجد سعر مسجل بعد. لن يستطيع التسعير استخدام هذا الورق حتى
              تضيف سعرًا.
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[24rem] text-sm">
                <thead className="border-b border-line text-right text-xs text-ink-muted">
                  <tr>
                    <th className="px-3 py-2 font-medium">السعر</th>
                    <th className="px-3 py-2 font-medium">تاريخ السريان</th>
                    <th className="px-3 py-2 font-medium">تاريخ الإدخال</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {prices.map((price) => (
                    <tr key={price.id}>
                      <td className="px-3 py-2 font-medium" dir="ltr">
                        {price.price}
                      </td>
                      <td className="px-3 py-2" dir="ltr">
                        {price.effective_from}
                      </td>
                      <td className="px-3 py-2 text-xs text-ink-muted">
                        {new Intl.DateTimeFormat("ar-EG", {
                          dateStyle: "medium",
                          timeStyle: "short",
                        }).format(new Date(price.created_at))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
