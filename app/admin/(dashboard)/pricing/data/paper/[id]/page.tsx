import Link from "next/link";
import { ArrowRight, AlertTriangle, CheckCircle2, Plus } from "lucide-react";
import { getPaper, listPaperPrices, savePaperAction } from "@/app/admin/(dashboard)/pricing/data/actions";
import { listPapers } from "@/lib/pricing/service";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function AdminPaperPage({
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

  const paper = getPaper(id);
  if (!paper) {
    return <p className="text-sm text-accent-gold">لا يوجد ورق بهذا المعرف</p>;
  }

  const prices = listPaperPrices(id);

  return (
    <div className="space-y-6">
      <Link href="/admin/pricing/data/papers" className="inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-brand">
        <ArrowRight className="size-4" aria-hidden />
        كل الأوراق
      </Link>

      {saved && (
        <p className="rounded-md border border-success/20 bg-success/5 p-3 text-sm text-success">
          تم حفظ التغييرات.
        </p>
      )}

      <div>
        <h1 className="text-2xl font-semibold">{paper.name}</h1>
        <p className="mt-1 text-sm text-ink-secondary" dir="ltr">{paper.unit || "—"}</p>
      </div>

      {error && (
        <p className="rounded-md border border-danger/20 bg-danger/5 p-3 text-sm text-danger">
          {error}
        </p>
      )}

      {/* --- بيانات الورق --- */}
      <section className="card p-5">
        <h2 className="text-base font-semibold">بيانات الورق</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="name_display" className="label">
              الاسم
            </label>
            <p className="field mt-1">{paper.name || "—"}</p>
          </div>
          <div>
            <label htmlFor="unit_display" className="label">
              الوحدة
            </label>
            <p className="field mt-1">{paper.unit || "—"}</p>
          </div>
          <div>
            <label htmlFor="type_display" className="label">
              النوع
            </label>
            <p className="field mt-1">{paper.type || "—"}</p>
          </div>
          <div>
            <label htmlFor="gsm_display" className="label">
              grammage
            </label>
            <p className="field mt-1">{paper.gsm || "—"}</p>
          </div>
          <div>
            <label htmlFor="dimensions_display" className="label">
              الأبعاد
            </label>
            <p className="field mt-1">
              {paper.width_cm && paper.height_cm ? `${paper.width_cm} × ${paper.height_cm} سم` : "—"}
            </p>
          </div>
          <div>
            <label htmlFor="supplier_display" className="label">
              المورد
            </label>
            <p className="field mt-1">{paper.supplier || "—"}</p>
          </div>
          <div>
            <label htmlFor="active_display" className="label">
              الحالة
            </label>
            <span
              className={`badge ${paper.active ? "badge-strong" : ""}`}
            >
              {paper.active ? "ظاهر" : "مخفي"}
            </span>
          </div>
        </div>
      </section>

      {/* --- الأسعار المسجلة --- */}
      {prices.length > 0 ? (
        <section className="card p-5">
          <h2 className="text-base font-semibold">أسعار الورق المسجلة</h2>
          <p className="mt-1 text-xs text-ink-secondary">
            الأسعار يتم تحديدها بتاريخ السريان، ويُستخدم السعر الساري في تاريخ حساب الطلب.
          </p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface-muted text-xs text-ink-muted">
                <tr>
                  <th className="px-3 py-2 text-start fontاريخ السريان</th>
                  <th className="px-3 py-2 text-start font-medium">السعر</th>
                  <th className="px-3 py-2 text-start font-medium">الإجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {prices.map((price) => (
                  <tr key={price.id} className="hover:bg-surface-muted/60">
                    <td className="px-3 py-2 text-xs">
                      {new Date(price.effective_from).toLocaleDateString("ar-EG", {
                        year: "numeric",
                        month: "long",
                        day: "numeric",
                      })}
                    </td>
                    <td className="px-3 py-2 text-xs text-brand">{price.price} EGP</td>
                    <td className="px-3 py-2 text-xs">
                      <Link
                        href={`/admin/pricing/data/papers/${paper.id}/price/${price.id}`}
                        className="text-xs text-brand hover:underline"
                      >
                        تعديل
                      </Link>
                      <button
                        onClick={() => {
                          if (
                            confirm(
                              `هل أنت متأكد من حذف سعر "${price.price}" EGP؟`,
                            )
                          ) {
                            // Delete would need a separate action
                          }
                        }}
                        className="text-xs text-accent-gold hover:underline"
                      >
                        حذف
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <div className="card p-8 text-center text-sm text-ink-muted">
          لا توجد أسعار مسجلة لهذا النوع من الورق. أضف سعر البداية أولاً.
        </div>
      )}

      {/* --- إضافة سعر جديد --- */}
      <section className="card p-5">
        <h2 className="text-base font-semibold">إضافة سعر جديد</h2>
        <p className="mt-1 text-xs leading-6 text-ink-secondary">
          حدد سعر البداية لهذا النوع من الورق وتاريخ سريانه.
        </p>
        <form
          action={savePaperAction}
          className="mt-4 space-y-3"
        >
          <input type="hidden" name="kind" value="papers" />
          <input type="hidden" name="id" value={paper.id} />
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
              min="0.0001"
            />
          </div>
          <div>
            <label htmlFor="new_effective_from" className="label">
              تاريخ البداية (YYYY-MM-DD) *
            </label>
            <input
              id="new_effective_from"
              name="new_effective_from"
              className="field"
              required
              maxLength={10}
              defaultValue=""
              type="date"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="btn-primary">
              إضافة سعر
            </button>
            <Link href="/admin/pricing/data/papers/${paper.id}" className="btn-secondary">
              إلغاء
            </Link>
          </div>
        </form>
      </section>
    </div>
  );
}