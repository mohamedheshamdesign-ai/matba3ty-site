import Link from "next/link";
import { AlertTriangle, CheckCircle2, ExternalLink, Plus } from "lucide-react";
import {
  isProductDirectReady,
  listCategories,
  listProducts,
} from "@/lib/catalog";
import { listPricingRules } from "@/lib/pricing/service";

export const dynamic = "force-dynamic";

export default function AdminProductsPage() {
  const products = listProducts({ includeInactive: true, limit: 200 });
  const categories = listCategories(false);
  const categoryNames = new Map(categories.map((category) => [category.id, category.name_ar]));
  const rules = new Map(listPricingRules().map((rule) => [rule.id, rule]));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">المنتجات</h1>
          <p className="mt-1 text-sm text-ink-secondary">
            إدارة النشر وطريقة التسعير لكل منتج.
          </p>
        </div>
        <Link href="/admin/products/new" className="btn-primary text-sm">
          <Plus className="size-4" aria-hidden />
          منتج جديد
        </Link>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-surface-muted text-xs text-ink-muted">
              <tr>
                <th className="px-4 py-3 text-start font-medium">المنتج</th>
                <th className="px-4 py-3 text-start font-medium">التصنيف</th>
                <th className="px-4 py-3 text-start font-medium">التسعير</th>
                <th className="px-4 py-3 text-start font-medium">الحالة</th>
                <th className="px-4 py-3 text-start font-medium">المتجر</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {products.map((product) => {
                const rule = product.pricing_rule_id
                  ? rules.get(product.pricing_rule_id)
                  : undefined;
                const directReady = isProductDirectReady(product);
                return (
                  <tr key={product.id} className="hover:bg-surface-muted/60">
                    <td className="px-4 py-3">
                      <Link href={`/admin/products/${product.id}`} className="font-medium text-brand hover:underline">
                        {product.name_ar}
                      </Link>
                      <p className="text-xs text-ink-muted" dir="ltr">{product.slug}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-ink-secondary">
                      {categoryNames.get(product.category_id || "") || "—"}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`badge ${product.pricing_mode === "direct" ? "badge-strong" : ""}`}>
                          {product.pricing_mode === "direct" ? "سعر مباشر" : "عرض سعر"}
                        </span>
                        {product.pricing_mode === "direct" && (
                          directReady ? (
                            <span className="inline-flex items-center gap-1 text-xs text-success">
                              <CheckCircle2 className="size-3.5" aria-hidden />
                              جاهز
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs text-accent-gold">
                              <AlertTriangle className="size-3.5" aria-hidden />
                              غير جاهز
                            </span>
                          )
                        )}
                      </div>
                      {rule && (
                        <p className="mt-1 text-xs text-ink-muted">
                          {rule.name} · v{rule.version} ·{" "}
                          {rule.status === "published" ? "منشورة" : "مسودة"}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`badge ${product.active ? "badge-strong" : ""}`}>
                        {product.active ? "منشور" : "مسودة"}
                      </span>
                      {product.featured === 1 && <span className="badge ms-1">مميز</span>}
                    </td>
                    <td className="px-4 py-3">
                      {product.active ? (
                        <Link
                          href={`/products/${product.slug}`}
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
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
