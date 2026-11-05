import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, ArrowRight } from "lucide-react";
import { AdminCategoryForm } from "@/components/admin-category-form";
import { getCurrentUser } from "@/lib/auth";
import { getCategoryById } from "@/lib/catalog";
import { get } from "@/lib/db";
import { deleteCategoryAction, updateCategoryAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function AdminCategoryEditPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const category = getCategoryById(id);
  if (!category) notFound();

  const query = await searchParams;
  const error = Array.isArray(query.error) ? query.error[0] : query.error;
  const saved = Array.isArray(query.saved) ? query.saved[0] : query.saved;

  const usage = get<{ c: number }>(
    "SELECT COUNT(*) AS c FROM products WHERE category_id = ?",
    category.id,
  );
  const productCount = usage?.c ?? 0;
  const user = await getCurrentUser();
  const canDelete = user?.role === "admin";

  return (
    <div className="space-y-6">
      <Link
        href="/admin/categories"
        className="inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-brand"
      >
        <ArrowRight className="size-4" aria-hidden />
        كل التصنيفات
      </Link>

      <div>
        <h1 className="text-2xl font-semibold">{category.name_ar}</h1>
        <p className="mt-1 text-sm text-ink-muted" dir="ltr">
          {category.slug}
        </p>
      </div>

      {saved && (
        <p className="rounded-md border border-success/20 bg-success/5 p-3 text-sm text-success">
          تم حفظ التصنيف.
        </p>
      )}

      <AdminCategoryForm
        action={updateCategoryAction}
        category={category}
        error={error}
      />

      <section className="card p-5">
        <h2 className="text-base font-semibold">حذف التصنيف</h2>
        {productCount > 0 ? (
          <p className="mt-2 flex items-start gap-2 text-sm text-ink-secondary">
            <AlertTriangle
              className="mt-0.5 size-4 shrink-0 text-accent-gold"
              aria-hidden
            />
            هذا التصنيف مرتبط بـ {productCount} منتج. لن يُحذف حتى تنقل المنتجات
            إلى تصنيف آخر أو تجعله «بدون تصنيف». يمكنك إخفاؤه الآن بدل حذفه.
          </p>
        ) : (
          <>
            <p className="mt-2 text-sm text-ink-secondary">
              الحذف نهائي. إن أردت إخفاءه مؤقتاً فقط، أزل علامة «ظاهر في المتجر»
              واحفظ.
            </p>
            {canDelete ? (
              <form action={deleteCategoryAction} className="mt-3">
                <input type="hidden" name="id" value={category.id} />
                <button type="submit" className="btn-secondary text-danger">
                  حذف التصنيف نهائياً
                </button>
              </form>
            ) : (
              <p className="mt-3 text-xs text-ink-muted">
                حذف التصنيفات متاح لحساب مدير فقط.
              </p>
            )}
          </>
        )}
      </section>
    </div>
  );
}
