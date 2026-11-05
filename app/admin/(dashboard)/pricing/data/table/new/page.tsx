import Link from "next/link";
import { ArrowRight, Plus } from "lucide-react";
import { saveTableAction } from "@/app/admin/(dashboard)/pricing/data/actions";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function AdminNewTablePage({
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
      <Link href="/admin/pricing/data/tables" className="inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-brand">
        <ArrowRight className="size-4" aria-hidden />
        كل جداول الأسعار
      </Link>
      <div>
        <h1 className="text-2xl font-semibold">جدول أسعار جديد</h1>
        <p className="mt-1 text-sm text-ink-secondary">
          حدد هيكلية الأسعار بناءً على الكمية أو الوحدة.
        </p>
      </div>
      <form className="space-y-6" action={saveTableAction}>
        <input type="hidden" name="kind" value="tables" />
        <input type="hidden" name="id" />

        <section className="card p-5">
          <h2 className="text-base font-semibold">بيانات الجدول</h2>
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
              <label htmlFor="price_type" className="label">
                نوع السعر
              </label>
              <select id="price_type" name="price_type" className="field" required>
                <option value="">حدد النوع</option>
                <option value="total">إجمالي (Total)</option>
                <option value="per_unit">لكل وحدة (Per Unit)</option>
              </select>
              <p className="hint text-xs text-ink-secondary">
                Total = سعر إجمالي للصفقة، Per Unit = سعر لكل وحدة
              </p>
            </div>
            <div>
              <label htmlFor="value_type" className="label">
                نوع القيمة
              </label>
              <select id="value_type" name="value_type" className="field" required>
                <option value="">حدد النوع</option>
                <option value="selling">سعر بيع (Selling)</option>
                <option value="cost">تكلفة (Cost)</option>
              </select>
              <p className="hint text-xs text-ink-secondary">
                Selling = السعر النهائي (لا يُطبق معامل)، Cost = التكلفة (يُطبق معامل المنتج)
              </p>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="entries_json" className="label">
                صفوف الجدول (JSON) *
              </label>
              <textarea
                id="entries_json"
                name="entries_json"
                className="field font-mono text-xs"
                rows={6}
                defaultValue="[]"
                spellCheck={false}
              />
              <p className="hint text-xs text-ink-secondary">
                مثال: [{"qty": "1", "variant": "", "price": "100"}, {"qty": "50", "variant": "", "price": "90"}, {"qty": "100", "variant": "", "price": "80"}]
                jeder صف لديه: الكمية، الخيار (اختياري)، السعر.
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
            حفظ الجدول
          </button>
          <Link href="/admin/pricing/data/tables" className="btn-secondary">
            إلغاء
          </Link>
        </div>
      </form>
    </div>
  );
}