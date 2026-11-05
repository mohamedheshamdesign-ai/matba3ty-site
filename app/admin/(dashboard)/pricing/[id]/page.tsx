import Link from "next/link";
import { notFound } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  EyeOff,
  Rocket,
  Save,
} from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import {
  getPricingRule,
  listFinishingOps,
  listMachines,
  listPapers,
  listPriceTables,
  listRoundingPolicies,
  validatePricingRule,
} from "@/lib/pricing/service";
import {
  publishPricingRuleAction,
  savePricingRuleAction,
  unpublishPricingRuleAction,
} from "../actions";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  name: "اسم القاعدة مطلوب.",
  strategy: "نظام التسعير غير صالح.",
  config: "إعدادات JSON غير صالحة. يجب أن تكون كائن JSON صحيحاً.",
  validation: "لا يمكن النشر قبل إصلاح كل المشاكل الظاهرة.",
};

const SAVED: Record<string, string> = {
  saved: "تم الحفظ.",
  draft: "تم حفظ التعديل. أُعيدت القاعدة إلى «مسودة» لأن الإعدادات تغيّرت، وانشترها بعد المراجعة.",
  published: "تم نشر القاعدة. ستُستخدم في حساب الأسعار فوراً.",
  unpublished: "تم إيقاف نشر القاعدة. لن تُستخدم في الأسعار المباشرة.",
};

export default async function AdminPricingDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const rule = getPricingRule(id);
  if (!rule) notFound();
  const user = await requireAdmin();
  const query = await searchParams;
  const error = Array.isArray(query.error) ? query.error[0] : query.error;
  const saved = Array.isArray(query.saved) ? query.saved[0] : query.saved;

  const issues = validatePricingRule(rule.id);
  const papers = listPapers();
  const machines = listMachines();
  const tables = listPriceTables();
  const roundings = listRoundingPolicies();
  const finishing = listFinishingOps();

  return (
    <div className="space-y-6">
      <Link href="/admin/pricing" className="inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-brand">
        <ArrowRight className="size-4" aria-hidden />
        كل القواعد
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{rule.name}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-ink-secondary">
            <span className={`badge ${rule.status === "published" ? "badge-strong" : ""}`}>
              {rule.status === "published" ? "منشورة" : "مسودة"}
            </span>
            <span className="badge">v{rule.version}</span>
            <span className="badge">{rule.strategy}</span>
            <span className="text-xs text-ink-muted">
              آخر تحديث{" "}
              {new Intl.DateTimeFormat("ar-EG", {
                dateStyle: "medium",
                timeStyle: "short",
              }).format(new Date(rule.updated_at))}
            </span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {rule.status === "published" ? (
            <form action={unpublishPricingRuleAction}>
              <input type="hidden" name="id" value={rule.id} />
              <button type="submit" className="btn-secondary text-sm">
                <EyeOff className="size-4" aria-hidden />
                إيقاف النشر
              </button>
            </form>
          ) : (
            <form action={publishPricingRuleAction}>
              <input type="hidden" name="id" value={rule.id} />
              <button type="submit" className="btn-primary text-sm" disabled={issues.length > 0}>
                <Rocket className="size-4" aria-hidden />
                نشر القاعدة
              </button>
            </form>
          )}
        </div>
      </div>

      {saved && SAVED[saved] && (
        <p className="rounded-md border border-success/20 bg-success/5 p-3 text-sm text-success">
          {SAVED[saved]}
        </p>
      )}
      {error && ERRORS[error] && (
        <p className="rounded-md border border-danger/20 bg-danger/5 p-3 text-sm text-danger">
          {ERRORS[error]}
        </p>
      )}
      {user.role !== "admin" && (
        <p className="rounded-md border border-line bg-surface-muted p-3 text-xs text-ink-muted">
          تعديل القواعد المنشورة والنشر وإيقاف النشر متاحة لحساب مدير فقط.
        </p>
      )}

      <section className={`card p-5 ${issues.length > 0 ? "border-accent-gold/40" : ""}`}>
        <h2 className="flex items-center gap-2 text-base font-semibold">
          {issues.length > 0 ? (
            <AlertTriangle className="size-4 text-accent-gold" aria-hidden />
          ) : (
            <CheckCircle2 className="size-4 text-success" aria-hidden />
          )}
          فحص القاعدة
        </h2>
        {issues.length === 0 ? (
          <p className="mt-2 text-sm text-success">لا توجد مشاكل ظاهرة. القاعدة جاهزة للنشر.</p>
        ) : (
          <ul className="mt-2 space-y-1 text-sm text-danger">
            {issues.map((issue) => (
              <li key={`${issue.field}-${issue.message}`}>
                <span className="font-medium">{issue.field}:</span> {issue.message}
              </li>
            ))}
          </ul>
        )}
      </section>

      <form action={savePricingRuleAction} className="space-y-5">
        <input type="hidden" name="id" value={rule.id} />
        <section className="card p-5">
          <h2 className="text-base font-semibold">بيانات القاعدة</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="name" className="label">
                الاسم *
              </label>
              <input id="name" name="name" className="field" required maxLength={160} defaultValue={rule.name} />
            </div>
            <div>
              <label htmlFor="strategy" className="label">
                نظام التسعير
              </label>
              <select id="strategy" name="strategy" className="field" defaultValue={rule.strategy}>
                <option value="detailed">تفصيلي (ورق + ماكينة + تشطيب)</option>
                <option value="table">جدول أسعار</option>
                <option value="hybrid">مختلط (جدول + تفاصيل)</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="notes" className="label">
                ملاحظات
              </label>
              <input id="notes" name="notes" className="field" maxLength={2000} defaultValue={rule.notes || ""} />
            </div>
          </div>
        </section>

        <section className="card p-5">
          <h2 className="text-base font-semibold">إعدادات JSON</h2>
          <p className="mt-1 text-xs leading-6 text-ink-muted">
            الحقول: product (strategy, multiplier, minPrice, components,
            allowedMachines, allowedFinishing, extras)، paperId، machineId،
            tableId، roundingPolicyId. أي تعديل هنا يحوّل القاعدة إلى مسودة
            ويزيد رقم النسخة.
          </p>
          <textarea
            name="config_json"
            className="field mt-3 font-mono text-xs"
            rows={20}
            spellCheck={false}
            dir="ltr"
            defaultValue={rule.config_json}
          />
        </section>

        <div className="flex flex-wrap gap-2">
          <button type="submit" className="btn-primary">
            <Save className="size-4" aria-hidden />
            حفظ الإعدادات
          </button>
          <Link href="/admin/pricing" className="btn-secondary">
            رجوع
          </Link>
        </div>
      </form>

      <section className="card p-5">
        <h2 className="text-base font-semibold">مراجع سريعة</h2>
        <p className="mt-1 text-xs text-ink-muted">
          استخدم المعرّفات التالية في إعدادات JSON. لا تعدّل الأسعار هنا.
        </p>
        <div className="mt-4 grid gap-4 text-xs lg:grid-cols-2">
          <details className="rounded-md border border-line p-3" open>
            <summary className="cursor-pointer font-medium text-ink">
              الورق ({papers.length})
            </summary>
            <ul className="mt-2 space-y-1">
              {papers.map((paper) => (
                <li key={paper.id} className="flex flex-wrap justify-between gap-2">
                  <span>{paper.name}</span>
                  <code dir="ltr" className="text-ink-muted">{paper.id}</code>
                </li>
              ))}
              {papers.length === 0 && <li className="text-ink-muted">لا يوجد ورق بعد.</li>}
            </ul>
          </details>

          <details className="rounded-md border border-line p-3" open>
            <summary className="cursor-pointer font-medium text-ink">
              الماكينات ({machines.length})
            </summary>
            <ul className="mt-2 space-y-1">
              {machines.map((machine) => (
                <li key={machine.id} className="flex flex-wrap justify-between gap-2">
                  <span>{machine.name}</span>
                  <code dir="ltr" className="text-ink-muted">{machine.id}</code>
                </li>
              ))}
              {machines.length === 0 && <li className="text-ink-muted">لا توجد ماكينات بعد.</li>}
            </ul>
          </details>

          <details className="rounded-md border border-line p-3">
            <summary className="cursor-pointer font-medium text-ink">
              جداول الأسعار ({tables.length})
            </summary>
            <ul className="mt-2 space-y-1">
              {tables.map((table) => (
                <li key={table.id} className="flex flex-wrap justify-between gap-2">
                  <span>{table.name}</span>
                  <code dir="ltr" className="text-ink-muted">{table.id}</code>
                </li>
              ))}
              {tables.length === 0 && <li className="text-ink-muted">لا توجد جداول بعد.</li>}
            </ul>
          </details>

          <details className="rounded-md border border-line p-3">
            <summary className="cursor-pointer font-medium text-ink">
              سياسات التقريب ({roundings.length})
            </summary>
            <ul className="mt-2 space-y-1">
              {roundings.map((rounding) => (
                <li key={rounding.id} className="flex flex-wrap justify-between gap-2">
                  <span>{rounding.name}</span>
                  <code dir="ltr" className="text-ink-muted">{rounding.id}</code>
                </li>
              ))}
            </ul>
          </details>

          <details className="rounded-md border border-line p-3 lg:col-span-2">
            <summary className="cursor-pointer font-medium text-ink">
              التشطيبات ({finishing.length})
            </summary>
            <ul className="mt-2 grid gap-1 sm:grid-cols-2">
              {finishing.map((op) => (
                <li key={op.id} className="flex flex-wrap justify-between gap-2">
                  <span>{op.name}</span>
                  <code dir="ltr" className="text-ink-muted">{op.id}</code>
                </li>
              ))}
            </ul>
          </details>
        </div>
      </section>
    </div>
  );
}
