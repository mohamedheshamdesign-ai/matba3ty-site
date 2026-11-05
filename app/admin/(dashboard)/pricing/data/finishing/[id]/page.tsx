import Link from "next/link";
import { ArrowRight, AlertTriangle, CheckCircle2 } from "lucide-react";
import { getFinishing, saveFinishingAction } from "@/app/admin/(dashboard)/pricing/data/actions";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function AdminFinishingPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const error = Array.isArray(query.error) ? query.error[0] : query.error;
  const saved = Array.isArray(query.saved) ? query.saved[0] : query.saved;
  const user = await getCurrentUser();
  const canManagePricing = user?.role === "admin";

  const finishing = getFinishing(id);
  if (!finishing) {
    return <p className="text-sm text-accent-gold">لا توجد عملية تشطيب بهذا المعرف</p>;
  }

  return (
    <div className="space-y-6">
      <Link href="/admin/pricing/data/finishing" className="inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-brand">
        <ArrowRight className="size-4" aria-hidden />
        كل عمليات التشطيب
      </Link>

      {saved && (
        <p className="rounded-md border border-success/20 bg-success/5 p-3 text-sm text-success">
          تم حفظ التغييرات.
        </p>
      )}

      <div>
        <h1 className="text-2xl font-semibold">{finishing.name}</h1>
        <p className="mt-1 text-sm text-ink-secondary" dir="ltr">{finishing.method || "—"}</p>
      </div>

      {error && (
        <p className="rounded-md border border-danger/20 bg-danger/5 p-3 text-sm text-danger">
          {error}
        </p>
      )}

      {/* --- بيانات العملية --- */}
      <section className="card p-5">
        <h2 className="text-base font-semibold">بيانات العملية</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="name_display" className="label">
              الاسم
            </label>
            <p className="field mt-1">{finishing.name || "—"}</p>
          </div>
          <div>
            <label htmlFor="method_display" className="label">
              طريقة الحساب
            </label>
            <p className="field mt-1">{finishing.method || "—"}</p>
          </div>
          <div>
            <label htmlFor="fixed_display" className="label">
              مبلغ ثابت
            </label>
            <p className="field mt-1">{finishing.fixed || "—"}</p>
          </div>
          <div>
            <label htmlFor="per_sheet_display" className="label">
              سعر الفرخ
            </label>
            <p className="field mt-1">{finishing.perSheet || "—"}</p>
          </div>
          <div>
            <label htmlFor="per_unit_display" className="label">
              سعر الوحدة
            </label>
            <p className="field mt-1">{finishing.perUnit || "—"}</p>
          </div>
          <div>
            <label htmlFor="per_operation_display" className="label">
              سعر العملية
            </label>
            <p className="field mt-1">{finishing.perOperation || "—"}</p>
          </div>
          <div>
            <label htmlFor="min_charge_display" className="label">
              الحد الأدنى للCharge
            </label>
            <p className="field mt-1">{finishing.minCharge || "—"}</p>
          </div>
          <div>
            <label htmlFor="repeat_mode_display" className="label">
              طريقة التكرار
            </label>
            <p className="field mt-1">
              {finishing.repeatMode || "—"}
            </p>
          </div>
          <div>
            <label htmlFor="tier_basis_display" className="label">
              أساس الشرائح
            </label>
            <p className="field mt-1">
              {finishing.tierBasis || "—"}
            </p>
          </div>
          <div>
            <label htmlFor="tier_price_type_display" className="label">
              نوع سعر الشرائح
            </label>
            <p className="field mt-1">
              {finishing.tierPriceType || "—"}
            </p>
          </div>
          <div>
            <label htmlFor="tiers_display" className="label">
              الشرائح
            </label>
            <pre className="field mt-1 font-mono text-xs" dir="ltr">
{finishing.tiers_json || "[]"}
            </pre>
          </div>
        </div>
      </section>

      {/* --- تعديل العملية --- */}
      <section className="card p-5">
        <h2 className="text-base font-semibold">تعديل العملية</h2>
        <p className="mt-1 text-xs leading-6 text-ink-secondary">
          قم بتعديل تكاليف وشروط العملية هنا.
        </p>
        <form
          action={saveFinishingAction}
          className="mt-4 space-y-3"
        >
          <input type="hidden" name="kind" value="finishing" />
          <input type="hidden" name="id" value={id} />
          <div>
            <label htmlFor="new_name" className="label">
              الاسم
            </label>
            <input
              id="new_name"
              name="new_name"
              className="field"
              defaultValue={finishing.name}
            />
          </div>
          <div className="sm:grid-cols-2">
            <div>
              <label htmlFor="new_method" className="label">
                طريقة الحساب
              </label>
              <input
                id="new_method"
                name="new_method"
                className="field"
                defaultValue={finishing.method || ""}
              />
            </div>
            <div>
              <label htmlFor="new_fixed" className="label">
                مبلغ ثابت
              </label>
              <input
                id="new_fixed"
                name="new_fixed"
                className="field"
                defaultValue={finishing.fixed || ""}
                type="number"
                min="0"
              />
            </div>
            <div>
              <label htmlFor="new_per_sheet" className="label">
                سعر الفرخ
              </label>
              <input
                id="new_per_sheet"
                name="new_per_sheet"
                className="field"
                defaultValue={finishing.perSheet || ""}
                type="number"
                min="0"
              />
            </div>
            <div>
              <label htmlFor="new_per_unit" className="label">
                سعر الوحدة
              </label>
              <input
                id="new_per_unit"
                name="new_per_unit"
                className="field"
                defaultValue={finishing.perUnit || ""}
                type="number"
                min="0"
              />
            </div>
            <div>
              <label htmlFor="new_per_operation" className="label">
                سعر العملية
              </label>
              <input
                id="new_per_operation"
                name="new_per_operation"
                className="field"
                defaultValue={finishing.perOperation || ""}
                type="number"
                min="0"
              />
            </div>
            <div>
              <label htmlFor="new_min_charge" className="label">
                الحد الأدنى للCharge
              </label>
              <input
                id="new_min_charge"
                name="new_min_charge"
                className="field"
                defaultValue={finishing.minCharge || ""}
                type="number"
                min="0"
              />
            </div>
          </div>
          <div className="sm:grid-cols-2">
            <div>
              <label htmlFor="new_repeat_mode" className="label">
                طريقة التكرار
              </label>
              <select id="new_repeat_mode" name="new_repeat_mode" className="field">
                <option value="">حدد方式</option>
                <option value="variable" ${finishing.repeatMode === "variable" ? "selected" : ""}>
                  متغير
                </option>
                <option value="all" ${finishing.repeatMode === "all" ? "selected" : ""}>
                  الجميع
                </option>
                <option value="none" ${finishing.repeatMode === "none" ? "selected" : ""}>
                  لا شيء
                </option>
              </select>
            </div>
            <div>
              <label htmlFor="new_tier_basis" className="label">
                أساس الشرائح
              </label>
              <select id="new_tier_basis" name="new_tier_basis" className="field">
                <option value="">لا شيء</option>
                <option value="sheets" ${finishing.tierBasis === "sheets" ? "selected" : ""}>
                  الأفرخ
                </option>
                <option value="units" ${finishing.tierBasis === "units" ? "selected" : ""}>
                  الوحدات
                </option>
              </select>
            </div>
            <div>
              <label htmlFor="new_tier_price_type" className="label">
                نوع سعر الشرائح
              </label>
              <select id="new_tier_price_type" name="new_tier_price_type" className="field">
                <option value="">لا شيء</option>
                <option value="flat" ${finishing.tierPriceType === "flat" ? "selected" : ""}>
                  مبلغ ثابت
                </option>
                <option value="rate" ${finishing.tierPriceType === "rate" ? "selected" : ""}>
                  سعر للوحدة
                </option>
              </select>
            </div>
            <div>
              <label htmlFor="new_tiers_json" className="label">
                الشرائح (JSON)
              </label>
              <textarea
                id="new_tiers_json"
                name="new_tiers_json"
                className="field font-mono text-xs"
                rows={4}
                defaultValue={finishing.tiers_json || "[]"}
                spellCheck={false}
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="btn-primary">
              حفظ التغييرات
            </button>
            <Link href="/admin/pricing/data/finishing/${id}" className="btn-secondary">
              إلغاء
            </Link>
          </div>
        </form>
      </section>
    </div>
  );
}