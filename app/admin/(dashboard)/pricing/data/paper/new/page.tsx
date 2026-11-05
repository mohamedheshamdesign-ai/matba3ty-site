import Link from "next/link";
import { ArrowRight, Plus } from "lucide-react";
import { savePaperAction } from "@/app/admin/(dashboard)/pricing/data/actions";
import { listPapers } from "@/lib/pricing/service";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function AdminNewPaperPage({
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
      <Link href="/admin/pricing/data/papers" className="inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-brand">
        <ArrowRight className="size-4" aria-hidden />
        كل الأوراق
      </Link>
      <div>
        <h1 className="text-2xl font-semibold">ورق جديد</h1>
        <p className="mt-1 text-sm text-ink-secondary">
          حدد مواصفات نوع الورق وأسعاره.
        </p>
      </div>
      <form className="space-y-6" action={savePaperAction}>
        <input type="hidden" name="kind" value="papers" />
        <input type="hidden" name="id" />

        <section className="card p-5">
          <h2 className="text-base font-semibold">بيانات الورق</h2>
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
              <label htmlFor="type" className="label">
                النوع
              </label>
              <input
                id="type"
                name="type"
                className="field"
                maxLength={100}
                defaultValue=""
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="gsm" className="label">
                grammage (غسماً) *
                {required: ", "}
              </label>
              <input
                id="gsm"
                name="gsm"
                className="field"
                required
                maxLength={20}
                defaultValue=""
                type="number"
                min="1"
                max="3000"
              />
              <p className="hint text-xs text-ink-muted">
                وزن الورق بالمتر المربع (للزركون كجم). اختياري للورق من النوع sheet أو ream.
              </p>
            </div>
            <div>
              <label htmlFor="width_cm" className="label">
                العرض (سم)
              </label>
              <input
                id="width_cm"
                name="width_cm"
                className="field"
                maxLength={20}
                defaultValue=""
                type="number"
                min="1"
                max="500"
              />
              <p className="hint text-xs text-ink-muted">
                العرض بالسنتيمترات. مطلوب للوحدات kg.
              </p>
            </div>
            <div>
              <label htmlFor="height_cm" className="label">
                الطول (سم)
              </label>
              <input
                id="height_cm"
                name="height_cm"
                className="field"
                maxLength={20}
                defaultValue=""
                type="number"
                min="1"
                max="500"
              />
              <p className="hint text-xs text-ink-muted">
                الطول بالسنتيمترات. مطلوب للوحدات kg.
              </p>
            </div>
            <div>
              <label htmlFor="unit" className="label">
                الوحدة *
              </label>
              <select id="unit" name="unit" className="field" required>
                <value="">حدد الوحدة</option>
                <option value="sheet">فرخ (Sheet)</option>
                <option value="ream">رزمة (Ream)</option>
                <option value="kg">كيلوجرام (kg)</option>
              </select>
            </div>
            <div>
              <label htmlFor="sheets_per_unit" className="label">
                عدد الأفرخ في الوحدة
              </label>
              <input
                id="sheets_per_unit"
                name="sheets_per_unit"
                className="field"
                maxLength={20}
                defaultValue=""
                type="number"
                min="1"
                max="100000"
              />
              <p className="hint text-xs text-ink-muted">
                عدد الأفرخ في الوحدة (للرزم فقط). الرقم 500 يعني أن الرزمة تحتوي 500 فرخ.
              </p>
            </div>
            <div>
              <label htmlFor="supplier" className="label">
                المورد
              </label>
              <input
                id="supplier"
                name="supplier"
                className="field"
                maxLength={200}
                defaultValue=""
              />
            </div>
            <div>
              <label htmlFor="notes" className="label">
                ملاحظات
              </label>
              <textarea
                id="notes"
                name="notes"
                className="field"
                maxLength={2000}
                rows={3}
                defaultValue=""
              />
            </div>
            <div className="flex items-end gap-2">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="active" defaultChecked /> ظاهر
              </label>
            </div>
          </div>
        </section>

        <section className="card p-5">
          <h2 className="text-base font-semibold">أسعار الورق</h2>
          <p className="mt-1 text-xs leading-6 text-ink-secondary">
            حدد سعر البداية لهذا النوع من الورق وتاريخ سريانه. يمكن إضافة أسعار لاحقاً.
          </p>
          <div className="mt-4 space-y-3">
            <div>
              <label htmlFor="paper_price" className="label">
                السعر (EGP) *
              </label>
              <input
                id="paper_price"
                name="paper_price"
                className="field"
                required
                maxLength={30}
                defaultValue=""
                type="number"
                min="0.0001"
              />
              <p className="hint text-xs text-ink-muted">
                السعر الأساسي للورق.
              </p>
            </div>
            <div>
              <label htmlFor="effective_from" className="label">
                تاريخ البداية (YYYY-MM-DD) *
              </label>
              <input
                id="effective_from"
                name="effective_from"
                className="field"
                required
                maxLength={10}
                defaultValue=""
                type="date"
              />
              <p className="hint text-xs text-ink-muted">
                التاريخ الذي يصبح فيه هذا السعر ساري المفعول.
              </p>
            </div>
          </div>
        </section>

        <div className="flex flex-wrap gap-2">
          <button type="submit" className="btn-primary">
            حفظ الورق
          </button>
          <Link href="/admin/pricing/data/papers" className="btn-secondary">
            إلغاء
          </Link>
        </div>
      </form>
    </div>
  );
}