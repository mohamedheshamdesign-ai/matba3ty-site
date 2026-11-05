import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { AdminCategoryForm } from "@/components/admin-category-form";
import { createCategoryAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function AdminNewCategoryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const error = Array.isArray(query.error) ? query.error[0] : query.error;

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
        <h1 className="text-2xl font-semibold">تصنيف جديد</h1>
        <p className="mt-1 text-sm text-ink-secondary">
          يُنشأ ظاهراً افتراضياً، لكنه لا يظهر في الصفحة الرئيسية حتى يُنشر له
          منتج واحد على الأقل.
        </p>
      </div>
      <AdminCategoryForm action={createCategoryAction} error={error} />
    </div>
  );
}
