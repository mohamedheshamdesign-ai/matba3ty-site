import Link from "next/link";
import { ArrowRight, AlertTriangle, CheckCircle2 } from "lucide-react";
import { getRoundingPolicy, saveRoundingAction } from "@/app/admin/(dashboard)/pricing/data/actions";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function AdminRoundingPage({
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

  const rounding = getRoundingPolicy(id);
  if (!rounding) {
    return <p className="text-sm text-accent-gold">لا توجد سياسة تقريب بهذا المعرف</p>;
  }

  const bands = rounding.bands_json ? JSON.parse(rounding.bands_json) : [];

  return (
    <div className="space-y-6">
      <Link href="/admin/pricing/data/rounding" className="inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-brand">
        <ArrowRight className="size-4" aria-hidden />
        سياسات التقريب
      </Link>

      {saved && (
        <p className="rounded-md border border-success/20 bg-success/5 p-3 text-sm text-success">
          تم حفظ التغييرات.
        </p>
      )}

      <div>
        <h1 className="text-2xl font-semibold">{rounding.name}</h1>
        <p className="mt-1 text-sm text-ink-secondary">{rounding.mode || "—"}</p>
      </div>

      {error && (
        <p className="rounded-md border border-danger/20 bg-danger/5 p-3 text-sm text-danger">
          {error}
        </p>
      )}

      {/* --- بيانات سياسة التقريب --- */}
      <section className="card p-5">
        <h2 className="text-base font-semibold">بيانات سياسة التقريب</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="name_display" className="label">
              الاسم
            </label>
            <p className="field mt-1">{rounding.name || "—"}</p>
          </div>
          <div>
            <label htmlFor="mode_display" className="label">
              سياسة التقريب
            </label>
            <span className="badge {rounding.mode === "bands" ? "badge-strong" : ""}">
              {rounding.mode}
            </span>
          </div>
          <div>
            <label htmlFor="increment_display" className="label">
              مقدار التقريب
            </label>
            <p className="field mt-1">
              {rounding.increment || "—"}
            </p>
          </div>
          <div>
            <label htmlFor="active_display" className="label">
              الحالة
            </label>
            <span
              className={`badge ${rounding.active ? "badge-strong" : ""}`}
            >
              {rounding.active ? "ظاهر" : "مخفي"}
            </span>
          </div>
        </div>
      </section>

      {/* --- شرائح التقريب --- */}
      <section className="card p-5">
        <h2 className="text-base font-semibold">شرائح التقريب</h2>
        <p className="mt-1 text-xs text-ink-secondary">
          سياسة Bands: كل شريحة لها حد upTo ومقدار increment واتجاه direction.
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-surface-muted text-xs text-ink-muted">
              <tr>
                <th className="px-3 py-2 text-start font-medium">حتى (upTo)</th>
                <th className="px-3 py-2 text-start font-medium">مقدار التقريب (increment)</th>
                <th className="px-3 py-2 text-start font-medium">اتجاه (direction)</th>
                <th className="px-3 py-2 text-start font-medium">الإجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {bands.map((band, index) => (
                <tr key={index} className="hover:bg-surface-muted/60">
                  <td className="px-3 py-2 text-xs">{band.upTo || "—"}</td>
                  <td className="px-3 py-2 text-xs">{band.increment || "—"}</td>
                  <td className="px-3 py-2 text-xs">
                    {band.direction === "up" ? "أعلى" : "أقرب"}
                  </td>
                  <td className="px-3 py-2 text-xs">
                    <Link
                      href={`/admin/pricing/data/rounding/${rounding.id}/band/${index}`}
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
        {bands.length === 0 && (
          <p className="mt-2 text-xs text-ink-muted">
            لا توجد شرائح defined. أضف شريحة أولى.
          </p>
        )}
      </section>

      {/* --- إضافة شريحة جديدة --- */}
      <section className="card p-5">
        <h2 className="text-base font-semibold">إضافة شريحة جديدة</h2>
        <p className="mt-1 text-xs leading-6 text-ink-secondary">
          أضف شريحة تقريب جديدة مع حد uppTo ومقدار increment واتجاه.
        </p>
        <form
          action={saveRoundingAction}
          className="mt-4 space-y-3"
        >
          <input type="hidden" name="kind" value="rounding" />
          <input type="hidden" name="id" value={id} />
          <div>
            <label htmlFor="new_up_to" className="label">
              حتى (upTo) *
            </label>
            <input
              id="new_up_to"
              name="new_up_to"
              className="field"
              required
              maxLength={30}
              defaultValue=""
              type="number"
              min="0.0001"
            />
          </div>
          <div>
            <label htmlFor="new_increment" className="label">
              مقدار التقريب (increment) *
            </label>
            <input
              id="new_increment"
              name="new_increment"
              className="field"
              required
              maxLength={30}
              defaultValue=""
              type="number"
              min="0.0001"
            />
          </div>
          <div>
            <label htmlFor="new_direction" className="label">
              اتجاه التقريب
            </label>
            <select id="new_direction" name="new_direction" className="field" required>
              <option value="">حدد الاتجاه</option>
              <option value="up">أعلى (up)</option>
              <option value="nearest">أقرب (nearest)</option>
            </select>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="btn-primary">
              إضافة شريحة
            </button>
            <Link href="/admin/pricing/data/rounding/${id}" className="btn-secondary">
              إلغاء
            </Link>
          </div>
        </form>
      </section>
    </div>
  );
}