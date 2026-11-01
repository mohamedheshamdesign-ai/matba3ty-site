import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { createPricingRuleAction } from "../actions";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  name: "اسم القاعدة مطلوب.",
  strategy: "نظام التسعير غير صالح.",
};

export default async function AdminNewPricingRulePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const error = Array.isArray(query.error) ? query.error[0] : query.error;
  return (
    <div className="space-y-6">
      <Link href="/admin/pricing" className="inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-brand">
        <ArrowRight className="size-4" aria-hidden />
        كل القواعد
      </Link>
      <div>
        <h1 className="text-2xl font-semibold">قاعدة تسعير جديدة</h1>
        <p className="mt-1 text-sm text-ink-secondary">
          تُنشأ كمسودة بإعدادات فارغة. أكمل الإعدادات واختبر القاعدة قبل النشر.
        </p>
      </div>
      {error && ERRORS[error] && (
        <p className="rounded-md border border-danger/20 bg-danger/5 p-3 text-sm text-danger">
          {ERRORS[error]}
        </p>
      )}
      <form action={createPricingRuleAction} className="card space-y-4 p-5">
        <div>
          <label htmlFor="name" className="label">
            اسم القاعدة *
          </label>
          <input id="name" name="name" className="field" required maxLength={160} placeholder="مثال: بطاقات عمل — ورق 350" />
        </div>
        <div>
          <label htmlFor="strategy" className="label">
            نظام التسعير
          </label>
          <select id="strategy" name="strategy" className="field" defaultValue="detailed">
            <option value="detailed">تفصيلي (ورق + ماكينة + تشطيب)</option>
            <option value="table">جدول أسعار</option>
            <option value="hybrid">مختلط (جدول + تفاصيل)</option>
          </select>
        </div>
        <div className="flex gap-2">
          <button type="submit" className="btn-primary">
            إنشاء القاعدة
          </button>
          <Link href="/admin/pricing" className="btn-secondary">
            إلغاء
          </Link>
        </div>
      </form>
    </div>
  );
}
