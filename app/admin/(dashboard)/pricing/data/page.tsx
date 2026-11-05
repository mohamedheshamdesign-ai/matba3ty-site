import Link from "next/link";
import { ArrowLeft, Database, FileJson } from "lucide-react";
import {
  PRICING_DATA_KINDS,
  PRICING_DATA_LABELS,
  listPricingData,
} from "@/lib/pricing-admin";

export const dynamic = "force-dynamic";

export default function AdminPricingDataPage() {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">بيانات التسعير</h1>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-ink-secondary">
            الأسعار الأساسية التي تبني عليها قواعد التسعير: الورق وأسعاره،
            الماكينات، التشطيبات، جداول الأسعار، وسياسات التقريب. أي تعديل هنا
            يؤثر على حسابات الأسعار الجديدة فورًا.
          </p>
        </div>
        <Link href="/admin/pricing" className="btn-secondary text-sm">
          <FileJson className="size-4" aria-hidden />
          قواعد التسعير
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {PRICING_DATA_KINDS.map((kind) => {
          const rows = listPricingData(kind);
          const active = rows.filter((row) => row.active).length;
          return (
            <Link
              key={kind}
              href={`/admin/pricing/data/${kind}`}
              className="card flex flex-col gap-3 p-5 transition hover:border-brand/40"
            >
              <span className="flex items-center gap-2 text-sm font-semibold text-brand">
                <Database className="size-4" aria-hidden />
                {PRICING_DATA_LABELS[kind]}
              </span>
              <span className="text-3xl font-semibold">{rows.length}</span>
              <span className="text-xs text-ink-muted">
                {active} مفعّل · {rows.length - active} موقوف
              </span>
              <span className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-brand">
                إدارة
                <ArrowLeft className="size-3.5" aria-hidden />
              </span>
            </Link>
          );
        })}
      </div>

      <section className="card p-5 text-sm leading-7 text-ink-secondary">
        <h2 className="text-base font-semibold text-ink">قبل التعديل</h2>
        <ul className="mt-2 list-inside list-disc space-y-1">
          <li>
            أسعار الورق تُحفظ بتاريخ سريان، ويُستخدم السعر الساري في تاريخ حساب
            الطلب.
          </li>
          <li>
            لا تحذف عنصرًا مستخدمًا في قاعدة منشورة. أوقفه بدلًا من ذلك؛ ستتوقف
            الأسعار الجديدة عن استخدامه بأمان.
          </li>
          <li>
            كل تعديل يُسجَّل في سجل النشاط باسم المستخدم ووقت التغيير.
          </li>
        </ul>
      </section>
    </div>
  );
}
