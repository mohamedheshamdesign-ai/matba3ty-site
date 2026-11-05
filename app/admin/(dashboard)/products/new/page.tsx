import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { AdminProductForm } from "@/components/admin-product-form";
import { getCurrentUser } from "@/lib/auth";
import { listCategories } from "@/lib/catalog";
import { listPricingRules } from "@/lib/pricing/service";
import { createProductAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function AdminNewProductPage({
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
      <Link href="/admin/products" className="inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-brand">
        <ArrowRight className="size-4" aria-hidden />
        كل المنتجات
      </Link>
      <div>
        <h1 className="text-2xl font-semibold">منتج جديد</h1>
        <p className="mt-1 text-sm text-ink-secondary">
          يُنشأ كمسودة افتراضياً. راجع البيانات وانشره عندما يكون جاهزاً.
        </p>
      </div>
      <AdminProductForm
        action={createProductAction}
        categories={listCategories(false)}
        rules={listPricingRules()}
        error={error}
        canManagePricing={canManagePricing}
      />
    </div>
  );
}
