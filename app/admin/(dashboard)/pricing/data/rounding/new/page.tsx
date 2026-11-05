import Link from "next/link";
import { ArrowRight, Plus } from "lucide-react";
import { saveRoundingAction } from "@/app/admin/(dashboard)/pricing/data/actions";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function AdminNewRoundingPage({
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
      <Link href="/admin/pricing/data/rounding" className="inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-brand">
        <ArrowRight className="size-4" aria-hidden />
        سياسات التقريب
      </Link>
      <div>
        <h1 className="text-2xl font-semibold">سياسة تقريب جديدة</h1>
        <p className="mt-1 text-sm text-ink-secondary">
          حدد طريقة التقريب والقيم للمنتج.
        </p>
      </div>
      <form className="space-y-6" action={saveRoundingAction}>
        <input type="hidden" name="kind" value="rounding" />
        <input type="hidden" name="id" />

        <section className="card p-5">
          <h2 className="text-base font-semibold">بيانات سياسة التقريب</h2>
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
                maxLength={160}
                defaultValue=""
              />
            </div>
            <div>
              <label htmlFor="mode" className="label">
                سياسة التقريب *
              </label>
              <select id="mode" name="mode" className="field" required>
                <option value="">حدد السياسة</option>
                <option value="none">لا شيء (لا rounding)</option>
                <option value="up_unit">أعلى وحدة (ceil to unit)</option>
                <option value="nearest_unit">أقرب وحدة (round to nearest)</option>
                <option value="up_increment">أعلى مضاعف (ceil to increment)</option>
                <option value="nearest_increment">أقرب مضاعف (round to increment)</option>
                <option value="bands">شرائح (bands with limits)</option>
              </select>
              <p className="hint text-xs text-ink-secondary">
                none = لا تقرب، up_unit = تدوير للأعلى لل nearest unit،
                nearest_unit = تدوير للأقرب، up_increment/nearest_increment = مضاعف،
                bands = شرائح بحدود upTo والتوجيه.
              </p>
            </div>
            <div>
              <label htmlFor="increment" className="label">
                مقدار التقريب
              </label>
              <input
                id="increment"
                name="increment"
                className="field"
                maxLength={30}
                defaultValue=""
                type="number"
                min="0.0001"
              />
              <p className="hint text-xs text-ink-secondary">
                مطلوب للسياسات: up_increment, nearest_increment, bands.
              </p>
            </div>
            <div>
              <label htmlFor="bands_json" className="label">
                الشرائح (JSON)
              </label>
              <textarea
                id="bands_json"
                name="bands_json"
                className="field font-mono text-xs"
                rows={4}
                defaultValue="[]"
                spellCheck={false}
              />
              <p className="hint text-xs text-ink-secondary">
                مثال: [{"upTo": "500", "increment": "10", "direction": "nearest"}, {"upTo": "1000", "increment": "25", "direction": "up"}]
                every shريحة: upTo (الحد الأقصى)، increment (مقدار التقريب)، direction (up أو nearest).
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
            حفظ سياسة التقريب
          </button>
          <Link href="/admin/pricing/data/rounding" className="btn-secondary">
            إلغاء
          </Link>
        </div>
      </form>
    </div>
  );
}