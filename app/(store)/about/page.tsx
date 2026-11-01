import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, BadgeCheck, Eye, Handshake, Layers, Palette, Printer } from "lucide-react";

export const metadata: Metadata = {
  title: "من نحن",
  description:
    "مطبعتي — منصة طباعة عربية تجمع المنتجات المطبوعة والتصميم بعناية في التفاصيل.",
};

const VALUES = [
  {
    icon: BadgeCheck,
    title: "وضوح قبل التنفيذ",
    text: "نراجع المواصفات ونرسل عرض سعر واضح قبل بدء العمل.",
  },
  {
    icon: Printer,
    title: "اهتمام بالتفاصيل",
    text: "المقاس، الخامة، الألوان والتشطيب تُراجع قبل الطباعة.",
  },
  {
    icon: Handshake,
    title: "تواصل مباشر",
    text: "نتواصل معك لأي توضيح أو بديل مناسب لطلبك.",
  },
] as const;

export default function AboutPage() {
  return (
    <div className="container-page py-12 sm:py-16">
      <div className="max-w-3xl">
        <p className="text-sm font-semibold text-accent-cyan">من نحن</p>
        <h1 className="mt-2 text-3xl font-semibold sm:text-4xl">
          مطبوعات تُقال بعناية
        </h1>
        <p className="mt-4 text-base leading-8 text-ink-secondary">
          مطبعتي منصة طباعة عربية تجمع منتجات ورقية وبانرات وخدمات تصميم في مكان
          واحد. هدفنا أن تكون رحلة طلب المطبوعات واضحة: تختار، ترسل تفاصيلك،
          تراجع عرض السعر، ثم نبدأ التنفيذ.
        </p>
      </div>

      <div className="mt-10 grid gap-5 md:grid-cols-3">
        {VALUES.map((value) => (
          <div key={value.title} className="card p-5">
            <span className="flex size-10 items-center justify-center rounded-lg bg-surface-muted text-brand">
              <value.icon className="size-5" aria-hidden />
            </span>
            <h2 className="mt-4 text-base font-semibold">{value.title}</h2>
            <p className="mt-1.5 text-sm leading-6 text-ink-secondary">{value.text}</p>
          </div>
        ))}
      </div>

      <div className="card mt-10 grid gap-6 p-6 md:grid-cols-2 sm:p-8">
        <div>
          <h2 className="text-2xl font-semibold">كيف نعمل؟</h2>
          <p className="mt-3 text-sm leading-7 text-ink-secondary">
            لا نعرض أسعاراً تقديرية غير مؤكدة. المنتجات التي تحتاج مراجعة تظهر
            كطلب عرض سعر، وبعد فهم التفاصيل نرسل رقماً واضحاً. بهذا تعرف ما
            تدفعه وما ستحصل عليه قبل التنفيذ.
          </p>
          <Link href="/quote" className="btn-primary mt-4">
            اطلب عرض سعر
            <ArrowLeft className="size-4" aria-hidden />
          </Link>
        </div>
        <ul className="space-y-3">
          {[
            { icon: Layers, text: "منتجات وخدمات متنوعة تحت سقف واحد." },
            { icon: Palette, text: "دعم في تجهيز الملفات والتصميم عند الحاجة." },
            { icon: Eye, text: "مراجعة بشرية قبل تأكيد السعر النهائي." },
          ].map((item) => (
            <li key={item.text} className="flex items-start gap-3 rounded-lg bg-surface-muted p-3 text-sm">
              <item.icon className="mt-0.5 size-4 shrink-0 text-accent-cyan" aria-hidden />
              {item.text}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
