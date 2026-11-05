import Link from "next/link";
import type { Category } from "@/lib/catalog";
import { CATEGORY_ICONS } from "@/lib/category-admin";

const ERRORS: Record<string, string> = {
  invalid: "تحقق من الحقول: الاسم والرابط مطلوبان، والأيقونة والترتيب يجب أن يكونا صالحين.",
  "slug-taken": "هذا الرابط مستخدم لتصنيف آخر.",
  "in-use": "لا يمكن حذف تصنيف مرتبط بمنتجات. انقل المنتجات لتصنيف آخر أولاً.",
};

const ICON_LABELS: Record<string, string> = {
  CreditCard: "بطاقة",
  FileText: "مستند",
  Tag: "ملصق",
  Stethoscope: "طبي",
  Package: "علبة",
  ShoppingBag: "كيس",
  Maximize: "مساحة كبيرة",
  Gift: "هدية",
  PenTool: "تصميم",
  BookOpen: "كتاب",
};

export function AdminCategoryForm({
  action,
  category,
  error,
}: {
  action: (formData: FormData) => void | Promise<void>;
  category?: Category;
  error?: string;
}) {
  return (
    <form action={action} className="space-y-6">
      {category && <input type="hidden" name="id" value={category.id} />}

      {error && ERRORS[error] && (
        <p className="rounded-md border border-danger/20 bg-danger/5 p-3 text-sm text-danger">
          {ERRORS[error]}
        </p>
      )}

      <section className="card p-5">
        <h2 className="text-base font-semibold">بيانات التصنيف</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="name_ar" className="label">
              الاسم بالعربية *
            </label>
            <input
              id="name_ar"
              name="name_ar"
              className="field"
              required
              maxLength={80}
              defaultValue={category?.name_ar}
            />
          </div>
          <div>
            <label htmlFor="slug" className="label">
              الرابط (slug) *
            </label>
            <input
              id="slug"
              name="slug"
              className="field"
              required
              maxLength={80}
              dir="ltr"
              pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
              defaultValue={category?.slug}
            />
            <p className="hint">
              يظهر في رابط التصفية: <span dir="ltr">/products?category=…</span>
            </p>
          </div>
          <div>
            <label htmlFor="name_en" className="label">
              الاسم بالإنجليزية
            </label>
            <input
              id="name_en"
              name="name_en"
              className="field"
              maxLength={80}
              dir="ltr"
              defaultValue={category?.name_en || ""}
            />
          </div>
          <div>
            <label htmlFor="icon" className="label">
              الأيقونة
            </label>
            <select
              id="icon"
              name="icon"
              className="field"
              defaultValue={category?.icon || ""}
            >
              <option value="">بدون أيقونة (علبة افتراضية)</option>
              {CATEGORY_ICONS.map((icon) => (
                <option key={icon} value={icon}>
                  {ICON_LABELS[icon] || icon} — {icon}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="description" className="label">
              الوصف
            </label>
            <textarea
              id="description"
              name="description"
              className="field"
              maxLength={300}
              defaultValue={category?.description || ""}
            />
          </div>
          <div>
            <label htmlFor="sort_order" className="label">
              ترتيب العرض
            </label>
            <input
              id="sort_order"
              name="sort_order"
              type="number"
              min={0}
              max={100000}
              className="field"
              defaultValue={category?.sort_order ?? 0}
            />
          </div>
          <div className="flex items-end pb-1">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="active"
                defaultChecked={category ? category.active === 1 : true}
              />
              ظاهر في المتجر
            </label>
          </div>
        </div>
      </section>

      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn-primary">
          حفظ التصنيف
        </button>
        <Link href="/admin/categories" className="btn-secondary">
          إلغاء
        </Link>
      </div>
    </form>
  );
}
