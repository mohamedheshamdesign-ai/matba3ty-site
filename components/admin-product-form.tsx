import Link from "next/link";
import type { Category, Product } from "@/lib/catalog";

type RuleOption = { id: string; name: string; status: string; version: number };

const ERRORS: Record<string, string> = {
  name: "اسم المنتج مطلوب (حرفان على الأقل).",
  slug: "الرابط يجب أن يكون حروفاً إنجليزية صغيرة وأرقاماً وشرطات فقط.",
  "slug-taken": "هذا الرابط مستخدم لمنتج آخر.",
  mode: "طريقة التسعير غير صالحة.",
  sort: "ترتيب العرض يجب أن يكون رقماً غير سالب.",
  options: "إعدادات الخيارات يجب أن تكون JSON صالحاً (كائن).",
  category: "التصنيف المحدد غير موجود.",
  rule: "قاعدة التسعير المحددة غير موجودة.",
  forbidden: "تعديل طريقة التسعير وربط قاعدة التسعير متاح لحساب مدير فقط.",
};

export function AdminProductForm({
  action,
  product,
  categories,
  rules,
  error,
  canManagePricing = true,
}: {
  action: (formData: FormData) => void | Promise<void>;
  product?: Product;
  categories: Category[];
  rules: RuleOption[];
  error?: string;
  canManagePricing?: boolean;
}) {
  const optionsDefault =
    product?.options_json ||
    JSON.stringify(
      {
        specs: ["المقاس", "الورق", "الكمية"],
        note: "أرسل التفاصيل للحصول على عرض سعر مؤكد.",
        fields: [],
      },
      null,
      2,
    );

  return (
    <form action={action} className="space-y-6">
      {product && <input type="hidden" name="id" value={product.id} />}

      {error && ERRORS[error] && (
        <p className="rounded-md border border-danger/20 bg-danger/5 p-3 text-sm text-danger">
          {ERRORS[error]}
        </p>
      )}

      <section className="card p-5">
        <h2 className="text-base font-semibold">البيانات الأساسية</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="name_ar" className="label">
              الاسم بالعربية *
            </label>
            <input id="name_ar" name="name_ar" className="field" required maxLength={160} defaultValue={product?.name_ar} />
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
              maxLength={120}
              defaultValue={product?.slug}
              dir="ltr"
              pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
            />
          </div>
          <div>
            <label htmlFor="category_id" className="label">
              التصنيف
            </label>
            <select id="category_id" name="category_id" className="field" defaultValue={product?.category_id || ""}>
              <option value="">بدون تصنيف</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name_ar}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="unit_label" className="label">
              وحدة البيع
            </label>
            <input id="unit_label" name="unit_label" className="field" maxLength={40} defaultValue={product?.unit_label || "قطعة"} />
          </div>
          <div>
            <label htmlFor="image_url" className="label">
              صورة المنتج
            </label>
            <input id="image_url" name="image_url" className="field" maxLength={500} defaultValue={product?.image_url || ""} type="url" placeholder="رابط صورة المنتج" />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="short_description" className="label">
              وصف مختصر
            </label>
            <input
              id="short_description"
              name="short_description"
              className="field"
              maxLength={300}
              defaultValue={product?.short_description || ""}
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="description" className="label">
              الوصف الكامل
            </label>
            <textarea
              id="description"
              name="description"
              className="field"
              maxLength={4000}
              defaultValue={product?.description || ""}
            />
          </div>
        </div>
      </section>

      <section className="card p-5">
        <h2 className="text-base font-semibold">التسعير والنشر</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {canManagePricing ? (
            <>
              <div>
                <label htmlFor="pricing_mode" className="label">
                  طريقة التسعير
                </label>
                <select
                  id="pricing_mode"
                  name="pricing_mode"
                  className="field"
                  defaultValue={product?.pricing_mode || "quote"}
                >
                  <option value="quote">طلب عرض سعر (آمن افتراضياً)</option>
                  <option value="direct">سعر مباشر من قاعدة منشورة</option>
                </select>
                <p className="hint">
                  «سعر مباشر» لا يعمل إلا بقاعدة تسعير منشورة ومكتملة. غير ذلك
                  يظهر للعميل كطلب عرض سعر.
                </p>
              </div>
              <div>
                <label htmlFor="pricing_rule_id" className="label">
                  قاعدة التسعير
                </label>
                <select
                  id="pricing_rule_id"
                  name="pricing_rule_id"
                  className="field"
                  defaultValue={product?.pricing_rule_id || ""}
                >
                  <option value="">بدون قاعدة</option>
                  {rules.map((rule) => (
                    <option key={rule.id} value={rule.id}>
                      {rule.name} — v{rule.version} (
                      {rule.status === "published" ? "منشورة" : "مسودة"})
                    </option>
                  ))}
                </select>
                <p className="hint">
                  تُدار القواعد من{" "}
                  <Link href="/admin/pricing" className="text-brand underline">
                    قواعد التسعير
                  </Link>
                  .
                </p>
              </div>
            </>
          ) : (
            <div className="sm:col-span-2 rounded-md border border-line bg-surface-muted p-3 text-xs leading-6 text-ink-secondary">
              <input
                type="hidden"
                name="pricing_mode"
                value={product?.pricing_mode || "quote"}
              />
              <input
                type="hidden"
                name="pricing_rule_id"
                value={product?.pricing_rule_id || ""}
              />
              <p>
                <strong>طريقة التسعير:</strong>{" "}
                {product?.pricing_mode === "direct"
                  ? "سعر مباشر من قاعدة منشورة"
                  : "طلب عرض سعر"}
              </p>
              <p>
                <strong>قاعدة التسعير:</strong>{" "}
                {rules.find((rule) => rule.id === product?.pricing_rule_id)?.name ||
                  "بدون قاعدة"}
              </p>
              <p className="mt-1 text-ink-muted">
                تغيير التسعير أو ربط قاعدة يظهر الأسعار للعملاء، لذلك متاح لحساب
                مدير فقط. باقي بيانات المنتج قابلة للتعديل.
              </p>
            </div>
          )}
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
              defaultValue={product?.sort_order ?? 0}
            />
          </div>
          <div className="flex items-end gap-5 pb-1">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="active" defaultChecked={product ? product.active === 1 : false} />
              منشور في المتجر
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="featured" defaultChecked={product ? product.featured === 1 : false} />
              منتج مميز
            </label>
          </div>
        </div>
      </section>

      <section className="card p-5">
        <h2 className="text-base font-semibold">خيارات المنتج (JSON)</h2>
        <p className="mt-1 text-xs leading-6 text-ink-muted">
          `specs` تظهر كقائمة مواصفات. `fields` تُنشئ نموذج تسعير مباشر
          (select/number) بالمفاتيح المسموحة: paperId, machineId, variant, sides,
          colorsFront, colorsBack, paperSheets, printSheets.
        </p>
        <textarea
          name="options_json"
          className="field mt-3 font-mono text-xs"
          rows={12}
          spellCheck={false}
          dir="ltr"
          defaultValue={optionsDefault}
        />
      </section>

      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn-primary">
          حفظ المنتج
        </button>
        <Link href="/admin/products" className="btn-secondary">
          إلغاء
        </Link>
      </div>
    </form>
  );
}
