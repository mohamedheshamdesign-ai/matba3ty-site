import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, ArrowRight, ExternalLink } from "lucide-react";
import { AdminProductForm } from "@/components/admin-product-form";
import { getCurrentUser } from "@/lib/auth";
import { getProductById, isProductDirectReady, listCategories } from "@/lib/catalog";
import { listPricingRules, validatePricingRule } from "@/lib/pricing/service";
import { updateProductAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function AdminProductEditPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const product = getProductById(id);
  if (!product) notFound();
  const query = await searchParams;
  const error = Array.isArray(query.error) ? query.error[0] : query.error;
  const saved = Array.isArray(query.saved) ? query.saved[0] : query.saved;

  const categories = listCategories(false);
  const rules = listPricingRules();
  const rule = product.pricing_rule_id
    ? rules.find((item) => item.id === product.pricing_rule_id)
    : undefined;
  const issues =
    product.pricing_rule_id && rule
      ? validatePricingRule(product.pricing_rule_id)
      : [];
  const directReady = isProductDirectReady(product);
  const user = await getCurrentUser();
  const canManagePricing = user?.role === "admin";

  return (
    <div className="space-y-6">
      <Link href="/admin/products" className="inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-brand">
        <ArrowRight className="size-4" aria-hidden />
        كل المنتجات
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{product.name_ar}</h1>
          <p className="mt-1 text-sm text-ink-muted" dir="ltr">{product.slug}</p>
        </div>
        {product.active === 1 && (
          <Link href={`/products/${product.slug}`} className="btn-secondary text-sm">
            <ExternalLink className="size-4" aria-hidden />
            عرض في المتجر
          </Link>
        )}
      </div>

      {saved && (
        <p className="rounded-md border border-success/20 bg-success/5 p-3 text-sm text-success">
          تم حفظ المنتج.
        </p>
      )}

      {product.pricing_mode === "direct" && !directReady && (
        <div className="flex items-start gap-2 rounded-md border border-accent-gold/30 bg-accent-gold/5 p-3 text-sm text-ink-secondary">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-accent-gold" aria-hidden />
          <p>
            المنتج مضبوط على «سعر مباشر» لكنه غير جاهز للبيع المباشر، لذلك سيظهر
            للعميل كطلب عرض سعر. تأكد من وجود قاعدة منشورة ومكتملة.
          </p>
        </div>
      )}

      {rule && issues.length > 0 && (
        <div className="rounded-md border border-danger/20 bg-danger/5 p-3 text-sm">
          <p className="font-semibold text-danger">قاعدة التسعير بها مشاكل:</p>
          <ul className="mt-1 list-inside list-disc text-xs text-danger">
            {issues.map((issue) => (
              <li key={`${issue.field}-${issue.message}`}>
                {issue.field}: {issue.message}
              </li>
            ))}
          </ul>
          <Link href={`/admin/pricing/${rule.id}`} className="mt-2 inline-block text-xs text-brand underline">
            مراجعة قاعدة التسعير
          </Link>
        </div>
      )}

      <AdminProductForm
        action={updateProductAction}
        product={product}
        categories={categories}
        rules={rules}
        error={error}
        canManagePricing={canManagePricing}
      />
    </div>
  );
}
