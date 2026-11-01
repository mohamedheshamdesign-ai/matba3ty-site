import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Building2, FileStack, MessageSquareText, ReceiptText } from "lucide-react";

export const metadata: Metadata = {
  title: "للشركات",
  description:
    "حلول مطبوعات للشركات: طلبات متعددة، مراجعة موحدة، ودعم في تجهيز الملفات.",
};

const BENEFITS = [
  {
    icon: FileStack,
    title: "طلبات متعددة",
    text: "أرسل احتياجات شركتك في طلب واحد أو عدة طلبات حسب الأولوية.",
  },
  {
    icon: MessageSquareText,
    title: "مراجعة موحدة",
    text: "نجمع الملاحظات والمواصفات في عرض واضح قبل التنفيذ.",
  },
  {
    icon: ReceiptText,
    title: "تنسيق الفوترة",
    text: "نرتب معك طريقة الفوترة والمستندات المطلوبة حسب اتفاقكم.",
  },
  {
    icon: Building2,
    title: "هوية متسقة",
    text: "نحافظ على ألوان وخطوط علامتك في كل المطبوعات.",
  },
] as const;

export default function BusinessPage() {
  return (
    <div className="container-page py-12 sm:py-16">
      <div className="grid gap-10 lg:grid-cols-[1.1fr_0.9fr] lg:items-start">
        <div>
          <p className="text-sm font-semibold text-accent-cyan">للشركات</p>
          <h1 className="mt-2 text-3xl font-semibold sm:text-4xl">
            مطبوعات شركتك في مكان واحد
          </h1>
          <p className="mt-4 text-base leading-8 text-ink-secondary">
            من بطاقات العمل إلى التغليف والبانرات، نساعد فريقك على تجهيز
            المطبوعات بمواصفات واضحة وعرض سعر مؤكد. أرسل احتياجك وسنراجعه معك.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/quote" className="btn-primary">
              اطلب عرض سعر للشركة
              <ArrowLeft className="size-4" aria-hidden />
            </Link>
            <Link href="/contact" className="btn-secondary">
              تواصل معنا
            </Link>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {BENEFITS.map((benefit) => (
            <div key={benefit.title} className="card p-5">
              <span className="flex size-10 items-center justify-center rounded-lg bg-surface-muted text-brand">
                <benefit.icon className="size-5" aria-hidden />
              </span>
              <h2 className="mt-3 text-sm font-semibold">{benefit.title}</h2>
              <p className="mt-1 text-xs leading-6 text-ink-secondary">{benefit.text}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="card mt-10 p-6 sm:p-8">
        <h2 className="text-2xl font-semibold">طلبات الشركات تحتاج ماذا؟</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          {[
            { title: "المواصفات", text: "المقاس، الخامة، الكمية، والتشطيب لكل صنف." },
            { title: "الملفات", text: "ملفات التصميم أو الهوية، أو طلب دعم في التجهيز." },
            { title: "التوزيع", text: "عدد الفروع أو العناوين وطريقة التسليم المطلوبة." },
          ].map((item, index) => (
            <div key={item.title} className="rounded-lg border border-line p-4">
              <span className="text-xs font-semibold text-accent-cyan">
                {String(index + 1).padStart(2, "0")}
              </span>
              <h3 className="mt-1 text-sm font-semibold">{item.title}</h3>
              <p className="mt-1 text-xs leading-6 text-ink-secondary">{item.text}</p>
            </div>
          ))}
        </div>
        <p className="mt-4 text-xs leading-6 text-ink-muted">
          لا ننشر خصومات أو شروط فوترة غير مؤكدة. تُحدد التفاصيل معك حسب حجم
          العمل وطريقة التنفيذ.
        </p>
      </div>
    </div>
  );
}
