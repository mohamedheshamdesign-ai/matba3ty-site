import Link from "next/link";
import { ArrowRight, Plus } from "lucide-react";
import { saveMachineAction } from "@/app/admin/(dashboard)/pricing/data/actions";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function AdminNewMachinePage({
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
      <Link href="/admin/pricing/data/machines" className="inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-brand">
        <ArrowRight className="size-4" aria-hidden />
        كل الماكينات
      </Link>
      <div>
        <h1 className="text-2xl font-semibold">ماكينة جديدة</h1>
        <p className="mt-1 text-sm text-ink-secondary">
          حدد مواصفات الماكينة وقواعد طباعة الزنكات والطباعة.
        </p>
      </div>
      <form className="space-y-6" action={saveMachineAction}>
        <input type="hidden" name="kind" value="machines" />
        <input type="hidden" name="id" />

        <section className="card p-5">
          <h2 className="text-base font-semibold">بيانات الماكينة</h2>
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
                مثلاً: offset, digital, screen printing
              </p>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="plate_rule_json" className="label">
                قاعدة زنكات (JSON) *
              </label>
              <textarea
                id="plate_rule_json"
                name="plate_rule_json"
                className="field font-mono text-xs"
                rows={8}
                defaultValue="{}"
                spellCheck={false}
              />
              <p className="hint text-xs text-ink-secondary">
                قواعد الزنكات المدعومة: per_color_per_side, per_color, fixed, none
                يجب أن يحتوي على "mode" و (perPlate أو fixedCount).
              </p>
            </div>
            <div>
              <label htmlFor="print_rule_json" className="label">
                قاعدة طباعة (JSON) *
              </label>
              <textarea
                id="print_rule_json"
                name="print_rule_json"
                className="field font-mono text-xs"
                rows={8}
                defaultValue="{}"
                spellCheck={false}
              />
              <p className="hint text-xs text-ink-secondary">
                قواعد الطباعة المدعومة: per_sheet, per_1000_sheets, per_unit, per_1000_units,
                tiered_sheets, tiered_units. يجب أن يحتوي على "basis" و "rate".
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
            حفظ الماكينة
          </button>
          <Link href="/admin/pricing/data/machines" className="btn-secondary">
            إلغاء
          </Link>
        </div>
      </form>
    </div>
  );
}