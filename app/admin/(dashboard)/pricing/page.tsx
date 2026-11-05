import Link from "next/link";
import { AlertTriangle, CheckCircle2, Database, Plus } from "lucide-react";
import { listPricingRules, validatePricingRule } from "@/lib/pricing/service";

export const dynamic = "force-dynamic";

export default function AdminPricingPage() {
  const rules = listPricingRules();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">قواعد التسعير</h1>
          <p className="mt-1 text-sm text-ink-secondary">
            لا يظهر سعر مباشر للعميل إلا من قاعدة منشورة ومكتملة.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/pricing/data" className="btn-secondary text-sm">
            <Database className="size-4" aria-hidden />
            بيانات التسعير
          </Link>
          <Link href="/admin/pricing/new" className="btn-primary text-sm">
            <Plus className="size-4" aria-hidden />
            قاعدة جديدة
          </Link>
        </div>
      </div>

      {rules.length === 0 ? (
        <div className="card p-8 text-center text-sm text-ink-muted">
          لا توجد قواعد تسعير بعد.
        </div>
      ) : (
        <div className="grid gap-4">
          {rules.map((rule) => {
            const issues = validatePricingRule(rule.id);
            return (
              <Link
                key={rule.id}
                href={`/admin/pricing/${rule.id}`}
                className="card flex flex-wrap items-center justify-between gap-4 p-5 transition-colors hover:border-line-strong"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold">{rule.name}</h2>
                    <span className={`badge ${rule.status === "published" ? "badge-strong" : ""}`}>
                      {rule.status === "published" ? "منشورة" : "مسودة"}
                    </span>
                    <span className="badge">v{rule.version}</span>
                    <span className="badge">{rule.strategy}</span>
                  </div>
                  <p className="mt-1 text-xs text-ink-muted">
                    آخر تحديث:{" "}
                    {new Intl.DateTimeFormat("ar-EG", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    }).format(new Date(rule.updated_at))}
                  </p>
                  {issues.length > 0 ? (
                    <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-accent-gold">
                      <AlertTriangle className="size-3.5" aria-hidden />
                      {issues.length} مشكلة تمنع النشر
                    </p>
                  ) : (
                    <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-success">
                      <CheckCircle2 className="size-3.5" aria-hidden />
                      جاهزة للنشر
                    </p>
                  )}
                </div>
                <span className="text-xs font-medium text-brand">مراجعة ←</span>
              </Link>
            );
          })}
        </div>
      )}

      <div className="rounded-lg border border-line bg-surface-muted p-4 text-xs leading-6 text-ink-muted">
        القواعد المنشورة هي الوحيدة التي تُستخدم في حساب الأسعار. تعديل قاعدة
        منشورة يعيدها إلى «مسودة» ويزيد رقم النسخة، ولا تظهر للعملاء حتى
        تنشرها مرة أخرى بعد المراجعة.
      </div>
    </div>
  );
}
