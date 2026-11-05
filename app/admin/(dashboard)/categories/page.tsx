import Link from "next/link";
import { ExternalLink, Plus } from "lucide-react";
import { listCategoriesWithCounts } from "@/lib/catalog";

export const dynamic = "force-dynamic";

export default async function AdminCategoriesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const deleted = Array.isArray(query.deleted) ? query.deleted[0] : query.deleted;
  const categories = listCategoriesWithCounts(false);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">التصنيفات</h1>
          <p className="mt-1 text-sm text-ink-secondary">
            التصنيفات التي تظهر في الصفحة الرئيسية وفي تصفية المنتجات. لا يظهر
            للعميل أي تصنيف بلا منتجات منشورة.
          </p>
        </div>
        <Link href="/admin/categories/new" className="btn-primary text-sm">
          <Plus className="size-4" aria-hidden />
          تصنيف جديد
        </Link>
      </div>

      {deleted && (
        <p className="rounded-md border border-success/20 bg-success/5 p-3 text-sm text-success">
          تم حذف التصنيف.
        </p>
      )}

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-surface-muted text-xs text-ink-muted">
              <tr>
                <th className="px-4 py-3 text-start font-medium">التصنيف</th>
                <th className="px-4 py-3 text-start font-medium">المنتجات</th>
                <th className="px-4 py-3 text-start font-medium">الترتيب</th>
                <th className="px-4 py-3 text-start font-medium">الحالة</th>
                <th className="px-4 py-3 text-start font-medium">المتجر</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {categories.map((category) => (
                <tr key={category.id} className="hover:bg-surface-muted/60">
                  <td className="px-4 py-3">
                    <Link
                      href={`/admin/categories/${category.id}`}
                      className="font-medium text-brand hover:underline"
                    >
                      {category.name_ar}
                    </Link>
                    <p className="text-xs text-ink-muted" dir="ltr">
                      {category.slug}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-xs text-ink-secondary">
                    {category.active_product_count} منشور
                    {category.product_count !== category.active_product_count && (
                      <span className="text-ink-muted">
                        {" "}
                        / {category.product_count} إجمالي
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-ink-secondary">
                    {category.sort_order}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`badge ${category.active ? "badge-strong" : ""}`}
                    >
                      {category.active ? "ظاهر" : "مخفي"}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {category.active && category.active_product_count > 0 ? (
                      <Link
                        href={`/products?category=${encodeURIComponent(category.slug)}`}
                        className="inline-flex items-center gap-1 text-xs text-brand hover:underline"
                      >
                        عرض
                        <ExternalLink className="size-3" aria-hidden />
                      </Link>
                    ) : (
                      <span className="text-xs text-ink-muted">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {categories.length === 0 && (
        <p className="text-sm text-ink-muted">
          لا توجد تصنيفات بعد. أنشئ تصنيفاً ثم اربط به المنتجات.
        </p>
      )}
    </div>
  );
}
