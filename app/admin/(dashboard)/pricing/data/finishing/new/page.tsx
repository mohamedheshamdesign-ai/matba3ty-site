import Link from "next/link";
import { ArrowRight, Plus } from "lucide-react";
import { saveFinishingAction } from "@/app/admin/(dashboard)/pricing/data/actions";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function AdminNewFinishingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const error = Array.isArray(query.error) ? query.error[0] : query.error;
  const user = await getCurrentUser();
  const canManagePricing = user?.role === "admin";

  return (
    <div className="space-y-6">
      <Link href="/admin/pricing/data/finishing" className="inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-brand">
        <ArrowRight className="size-4" aria-hidden />
        كل عمليات التشطيب
      </Link>
      <div>
        <h1 className="text-2xl font-semibold">عملية تشطيب جديدة</h1>
        <p className="mt-1 text-sm text-ink-secondary">
          حدد تكاليف العملية والشروط والتقسيط.
        </p>
      </div>
      <form className="space-y-6" action={saveFinishingAction}>
        <input type="hidden" name="kind" value="finishing" />
        <input type="hidden" name="id" />

        <section className="card p-5">
          <h2 className="text-base font-semibold">بيانات العملية</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="name" className="label">
                الاسم *
              </label>
              <input
                id="name"
                name="name"
                className="field"
                required
                maxLength={200}
                defaultValue=""
              />
            </div>
            <div>
              <label htmlFor="method" className="label">
                طريقة الحساب
              </label>
              <input
                id="method"
                name="method"
                className="field"
                maxLength={100}
                defaultValue=""
              />
              <p className="hint text-xs text-ink-secondary">
                مثلاً: per_sheet, per_unit, per_operation
              </p>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="fixed" className="label">
                مبلغ ثابت (EGP)
              </label>
              <input
                id="fixed"
                name="fixed"
                className="field"
                maxLength={20}
                defaultValue=""
                type="number"
                min="0"
              />
              <p className="hint text-xs text-ink-muted">
                مبلغ ثابت يُضاف في كل عملية irrespective of quantity.
              </p>
            </div>
            <div>
              <label htmlFor="per_sheet" className="label">
                سعر الفرخ (EGP/فرخة)
              </label>
              <input
                id="per_sheet"
                name="per_sheet"
                className="field"
                maxLength={20}
                defaultValue=""
                type="number"
                min="0"
              />
              <p className="hint text-xs text-ink-muted">
                cost per sheet of paper.
              </p>
            </div>
            <div>
              <label htmlFor="per_unit" className="label">
                سعر الوحدة (EGP/وحدة)
              </label>
              <input
                id="per_unit"
                name="per_unit"
                className="field"
                maxLength={20}
                defaultValue=""
                type="number"
                min="0"
              />
              <p className="hint text-xs text-ink-muted">
                cost per unit of product.
              </p>
            </div>
            <div>
              <label htmlFor="per_operation" className="label">
                سعر العملية (EGP/عملية)
              </label>
              <input
                id="per_operation"
                name="per_operation"
                className="field"
                maxLength={20}
                defaultValue=""
                type="number"
                min="0"
              />
              <p className="hint text-xs text-ink-muted">
                cost per machine run.
              </p>
            </div>
            <div>
              <label htmlFor="min_charge" className="label">
                الحد الأدنى للCharge (EGP)
              </label>
              <input
                id="min_charge"
                name="min_charge"
                className="field"
                maxLength={20}
                defaultValue=""
                type="number"
                min="0"
              />
              <p className="hint text-xs text-ink-muted">
                يُطبق إذا كانtotal أقل من هذا المبلغ.
              </p>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="repeat_mode" className="label">
                طريقة التكرار
              </label>
              <select id="repeat_mode" name="repeat_mode" className="field" required>
                <option value="">حدد方式</option>
                <option value="variable">متغير (fixed + variable × repeats)</option>
                <option value="all">الجميع ((fixed + variable) × repeats)</option>
                <option value="none">لا شيء (fixed + variable، لا يتأثر المتكرر)</option>
              </select>
            </div>
            <div>
              <label htmlFor="tier_basis" className="label">
                أساس الشرائح
              </label>
              <select id="tier_basis" name="tier_basis" className="field">
                <option value="">لا شيء (إذا لم توجد شرائح)</option>
                <option value="sheets">الأفرخ</option>
                <option value="units">الوحدات</option>
              </select>
              <p className="hint text-xs text-ink-secondary">
                Basis for tier pricing (if tiers are configured).
              </p>
            </div>
            <div>
              <label htmlFor="tier_price_type" className="label">
                نوع سعر الشرائح
              </label>
              <select id="tier_price_type" name="tier_price_type" className="field">
                <option value="">لا شيء</option>
                <option value="flat">مبلغ ثابت لكل شريحة</option>
                <option value="rate">سعر للوحدة × قيمة الشريحة</option>
              </select>
              <p className="hint text-xs text-ink-secondary">
                flat = مبلغ ثابت للطرف، rate = القيمة × الكمية في الطرف.
              </p>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="tiers_json" className="label">
                الشرائح (JSON)
              </label>
              <textarea
                id="tiers_json"
                name="tiers_json"
                className="field font-mono text-xs"
                rows={4}
                defaultValue="[]"
                spellCheck={false}
              />
              <p className="hint text-xs text-ink-secondary">
                مثال: [{"from": "1", "to": "100", "value": "50"}, {"from": "101", "to": null, "value": "40"}]
              </p>
            </div>
            <div className="flex items-end gap-2">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="active" defaultChecked /> ظاهر
              </label>
            </div>
          </div>
        </section>

        <div className="flex flex-wrap gap-2">
          <button type="submit" className="btn-primary">
            حفظ العملية
          </button>
          <Link href="/admin/pricing/data/finishing" className="btn-secondary">
            إلغاء
          </Link>
        </div>
      </form>
    </div>
  );
}