import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, FileCheck2, Layers, PenTool, Sparkles } from "lucide-react";

export const metadata: Metadata = {
  title: "خدمات التصميم",
  description:
    "تصميم هوية بصرية ومطبوعات: شعار، ألوان، ومواد مطبوعة متناسقة. اطلب عرض سعر حسب نطاق العمل.",
};

const SERVICES = [
  {
    icon: PenTool,
    title: "شعار وهوية بصرية",
    text: "بناء شعار وألوان وخطوط ونظام استخدام متسق لعلامتك.",
  },
  {
    icon: Layers,
    title: "مطبوعات متناسقة",
    text: "بطاقات عمل، فلايرات، أكياس ومنيوهات بنفس الهوية.",
  },
  {
    icon: FileCheck2,
    title: "تجهيز ملفات الطباعة",
    text: "مراجعة الملفات والمقاسات والهوامش قبل الإرسال للطباعة.",
  },
  {
    icon: Sparkles,
    title: "تطوير التصميم الحالي",
    text: "تحسين تصميم قائم أو تكييفه لمقاسات واستخدامات جديدة.",
  },
] as const;

export default function DesignPage() {
  return (
    <div className="container-page py-12 sm:py-16">
      <div className="max-w-3xl">
        <p className="text-sm font-semibold text-accent-cyan">خدمات التصميم</p>
        <h1 className="mt-2 text-3xl font-semibold sm:text-4xl">
          تصميم يليق بعلامتك
        </h1>
        <p className="mt-4 text-base leading-8 text-ink-secondary">
          التصميم الجيد يبدأ من فهم علامتك وجمهورك. نحدد نطاق العمل والمخرجات
          المطلوبة قبل تقديم عرض السعر، حتى تكون النتيجة واضحة من البداية.
        </p>
      </div>

      <div className="mt-10 grid gap-5 sm:grid-cols-2">
        {SERVICES.map((service) => (
          <div key={service.title} className="card flex gap-4 p-5">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-surface-muted text-brand">
              <service.icon className="size-5" aria-hidden />
            </span>
            <div>
              <h2 className="text-base font-semibold">{service.title}</h2>
              <p className="mt-1 text-sm leading-6 text-ink-secondary">{service.text}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="hero-mesh mt-10 rounded-2xl p-6 text-white sm:p-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-2xl font-semibold text-white">عندك مشروع تصميم؟</h2>
            <p className="mt-2 max-w-xl text-sm leading-7 text-white/75">
              أرسل نطاق العمل والمخرجات المطلوبة والموعد المتوقع، وسنراجع الطلب
              ونرسل عرض سعر.
            </p>
          </div>
          <Link href="/quote" className="btn-primary shrink-0 bg-white text-brand hover:bg-white/90">
            اطلب عرض سعر
            <ArrowLeft className="size-4" aria-hidden />
          </Link>
        </div>
      </div>
    </div>
  );
}
