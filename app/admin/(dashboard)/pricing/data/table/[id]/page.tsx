import Link from "next/link";
import { ArrowRight, AlertTriangle, CheckCircle2 } from "lucide-react";
import { getPriceTable, saveTableAction } from "@/app/admin/(dashboard)/pricing/data/actions";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function AdminTablePage({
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

  const table = getPriceTable(id);
  if (!table) {
    return <p className="text-sm text-accent-gold">لا يوجد جدول أسعار بهذا المعرف</p>;
  }

  const entries = table.entries_json ? JSON.parse(table.entries_json) : [];

  return (
    <div className="space-y-6">
      <Link href="/admin/pricing/data/tables" className="inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-brand">
        <ArrowRight className="size-4" aria-hidden />
        كل جداول الأسعار
      </Link>

      {saved && (
        <p className="rounded-md border border-success/20 bg-success/5 p-3 text-sm text-success">
          تم حفظ التغييرات.
        </p>
      )}

      <div>
        <h1 className="text-2xl font-semibold">{table.name}</h1>
        <p className="mt-1 text-sm text-ink-secondary">
          {table.price_type} / {table.value_type}
        </p>
      </div>

      {error && (
        <p className="rounded-md border border-danger/20 bg-danger/5 p-3 text-sm text-danger">
          {error}
        </p>
      )}

      {/* --- بيانات الجدول --- */}
      <section className="card p-5">
        <h2 className="text-base font-semibold">بيانات الجدول</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="name_display" className="label">
              الاسم
            </label>
            <p className="field mt-1">{table.name || "—"}</p>
          </div>
          <div>
            <label htmlFor="price_type_display" className="label">
              نوع السعر
            </label>
            <span className="badge {table.price_type === "total" ? "badge-strong" : ""}">
              {table.price_type}
            </span>
          </div>
          <div>
            <label htmlFor="value_type_display" className="label">
              نوع القيمة
            </label>
            <span className="badge {table.value_type === "selling" ? "badge-strong" : ""}">
              {table.value_type}
            </span>
          </div>
          <div>
            <label htmlFor="active_display" className="label">
              الحالة
            </label>
            <span
              className={`badge ${table.active ? "badge-strong" : ""}`}
            >
              {table.active ? "ظاهر" : "مخفي"}
            </span>
          </div>
        </div>
      </section>

      {/* --- صفوف الجدول --- */}
      <section className="card p-5">
        <h2 className="text-base font-semibold">صفوف الجدول</h2>
        <p className="mt-1 text-xs text-ink-secondary">
          كل صف له كمية محددة وسعر (واختياري خيار).
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-surface-muted text-xs text-ink-muted">
              <tr>
                <th className="px-3 py-2 text-start font-medium">الكمية</th>
                <th className="px-3 py-2 text-start font-medium">الخيار</th>
                <th className="px-3 py-2 text-start font-medium">السعر (EGP)</th>
                <th className="px-3 py-2 text-start font-medium">الإجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {entries.map((entry, index) => (
                <tr key={index} className="hover:bg-surface-muted/60">
                  <td className="px-3 py-2 text-xs">{entry.qty}</td>
                  <td className="px-3 py-2 text-xs">{entry.variant || "—"}</td>
                  <td className="px-3 py-2 text-xs text-brand">{entry.price} EGP</td>
                  <td className="px-3 py-2 text-xs">
                    <Link
                      href={`/admin/pricing/data/tables/${table.id}/entry/${index}`}
                      className="text-xs text-brand hover:underline"
                    >
                      تعديل
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {entries.length === 0 && (
          <p className="mt-2 text-xs text-ink-muted">
            لا توجد صفوف في الجدول. أضف صفًا أولاً.
          </p>
        )}
      </section>

      {/* --- إضافة صف جديد --- */}
      <section className="card p-5">
        <h2 className="text-base font-semibold">إضافة صف جديد</h2>
        <p className="mt-1 text-xs leading-6 text-ink-secondary">
          حدد الكمية والسعر لهذا الصف.
        </p>
        <form
          action={saveTableAction}
          className="mt-4 space-y-3"
        >
          <input type="hidden" name="kind" value="tables" />
          <input type="hidden" name="id" value={id} />
          <div>
            <label htmlFor="new_qty" className="label">
              الكمية *
            </label>
            <input
              id="new_qty"
              name="new_qty"
              className="field"
              required
              maxLength={10}
              defaultValue=""
              type="number"
              min="1"
            />
          </div>
          <div>
            <label htmlFor="new_variant" className="label">
              الخيار (اختياري)
            </label>
            <input
              id="new_variant"
              name="new_variant"
              className="field"
              maxLength={80}
              defaultValue=""
            />
          </div>
          <div>
            <label htmlFor="new_price" className="label">
              السعر (EGP) *
            </label>
            <input
              id="new_price"
              name="new_price"
              className="field"
              required
              maxLength={30}
              defaultValue=""
              type="number"
              min="0"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="btn-primary">
              إضافة صف
            </button>
            <Link href="/admin/pricing/data/tables/${id}" className="btn-secondary">
              إلغاء
            </Link>
          </div>
        </form>
      </section>
    </div>
  );
}