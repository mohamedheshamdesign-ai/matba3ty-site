import Link from "next/link";
import { ArrowRight, AlertTriangle, CheckCircle2 } from "lucide-react";
import { getMachine, saveMachineAction } from "@/app/admin/(dashboard)/pricing/data/actions";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function AdminMachinePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const error = Array.isArray(query.error) ? query.error[0] : query.error;
  const saved = Array.isArray(query.saved) ? query.saved[0] : query.saved;
  const user = await getCurrentUser();
  const canManagePricing = user?.role === "admin";

  const machine = getMachine(id);
  if (!machine) {
    return <p className="text-sm text-accent-gold">لا توجد ماكينة بهذا المعرف</p>;
  }

  const plateRule = machine.plate_rule_json ? JSON.parse(machine.plate_rule_json) : {};
  const printRule = machine.print_rule_json ? JSON.parse(machine.print_rule_json) : {};

  return (
    <div className="space-y-6">
      <Link href="/admin/pricing/data/machines" className="inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-brand">
        <ArrowRight className="size-4" aria-hidden />
        كل الماكينات
      </Link>

      {saved && (
        <p className="rounded-md border border-success/20 bg-success/5 p-3 text-sm text-success">
          تم حفظ التغييرات.
        </p>
      )}

      <div>
        <h1 className="text-2xl font-semibold">{machine.name}</h1>
        <p className="mt-1 text-sm text-ink-secondary" dir="ltr">{machine.method || "—"}</p>
      </div>

      {error && (
        <p className="rounded-md border border-danger/20 bg-danger/5 p-3 text-sm text-danger">
          {error}
        </p>
      )}

      {/* --- بيانات الماكينة --- */}
      <section className="card p-5">
        <h2 className="text-base font-semibold">بيانات الماكينة</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="name_display" className="label">
              الاسم
            </label>
            <p className="field mt-1">{machine.name || "—"}</p>
          </div>
          <div>
            <label htmlFor="method_display" className="label">
              طريقة الحساب
            </label>
            <p className="field mt-1">{machine.method || "—"}</p>
          </div>
          <div>
            <label htmlFor="plate_rule_display" className="label">
              قاعدة الزنكات
            </label>
            <pre className="field mt-1 font-mono text-xs" dir="ltr">
{JSON.stringify(plateRule, null, 2)}
            </pre>
          </div>
          <div>
            <label htmlFor="print_rule_display" className="label">
              قاعدة الطباعة
            </label>
            <pre className="field mt-1 font-mono text-xs" dir="ltr">
{JSON.stringify(printRule, null, 2)}
            </pre>
          </div>
          <div>
            <label htmlFor="active_display" className="label">
              الحالة
            </label>
            <span
              className={`badge ${machine.active ? "badge-strong" : ""}`}
            >
              {machine.active ? "ظاهر" : "مخفي"}
            </span>
          </div>
        </div>
      </section>

      {/* --- تعديل قواعد الماكينة --- */}
      <section className="card p-5">
        <h2 className="text-base font-semibold">تعديل قواعد الماكينة</h2>
        <p className="mt-1 text-xs leading-6 text-ink-secondary">
          يمكنك تعديل قواعد زنكات وطباعة الماكينة هنا. التغييرات ستؤثر على جميع المنتجات
          المرتبطة بهذه الماكينة.
        </p>
        <form
          action={saveMachineAction}
          className="mt-4 space-y-3"
        >
          <input type="hidden" name="kind" value="machines" />
          <input type="hidden" name="id" value={id} />
          <div>
            <label htmlFor="new_name" className="label">
              اسم الماكينة
            </label>
            <input
              id="new_name"
              name="new_name"
              className="field"
              defaultValue={machine.name}
            />
          </div>
          <div className="sm:grid-cols-2">
            <div>
              <label htmlFor="new_method" className="label">
                طريقة الحساب
              </label>
              <input
                id="new_method"
                name="new_method"
                className="field"
                defaultValue={machine.method || ""}
              />
            </div>
            <div>
              <label htmlFor="new_plate_rule" className="label">
                قاعدة زنكات (JSON)
              </label>
              <textarea
                id="new_plate_rule"
                name="new_plate_rule"
                className="field font-mono text-xs"
                rows={4}
                defaultValue={machine.plate_rule_json || ""}
                spellCheck={false}
              />
            </div>
            <div>
              <label htmlFor="new_print_rule" className="label">
                قاعدة طباعة (JSON)
              </label>
              <textarea
                id="new_print_rule"
                name="new_print_rule"
                className="field font-mono text-xs"
                rows={4}
                defaultValue={machine.print_rule_json || ""}
                spellCheck={false}
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="btn-primary">
              حفظ التغييرات
            </button>
            <Link href="/admin/pricing/data/machines/${id}" className="btn-secondary">
              إلغاء
            </Link>
          </div>
        </form>
      </section>
    </div>
  );
}