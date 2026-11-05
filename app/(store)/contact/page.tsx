import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Mail, MapPin, MessageCircle, Phone } from "lucide-react";
import { FacebookIcon, InstagramIcon } from "@/components/social-icons";
import { getSettings, normalizeWhatsAppNumber } from "@/lib/settings";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "تواصل معنا",
  description: "تواصل مع مطبعتي لاستفسارات الطباعة والتصميم وطلبات عروض السعر.",
};

export default function ContactPage() {
  const settings = getSettings();
  const whatsapp = normalizeWhatsAppNumber(settings.whatsapp || "");
  const hasDirectChannels = Boolean(
    settings.phone || whatsapp || settings.email || settings.address,
  );

  return (
    <div className="container-page py-12 sm:py-16">
      <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr]">
        <div>
          <p className="text-sm font-semibold text-accent-cyan">تواصل</p>
          <h1 className="mt-2 text-3xl font-semibold sm:text-4xl">كيف نساعدك؟</h1>
          <p className="mt-4 text-base leading-8 text-ink-secondary">
            للاستفسار عن منتج أو طلب عرض سعر، أرسل التفاصيل من صفحة عرض السعر
            وسنراجعها.
            {hasDirectChannels
              ? " ويمكنك التواصل مباشرة من القنوات المتاحة."
              : " قنوات التواصل المباشرة غير منشورة بعد، لذا نموذج عرض السعر هو الطريقة المتاحة حالياً."}
          </p>
          <Link href="/quote" className="btn-primary mt-5">
            اطلب عرض سعر
            <ArrowLeft className="size-4" aria-hidden />
          </Link>

          <div className="mt-8 space-y-3">
            {settings.phone && (
              <a
                href={`tel:${settings.phone.replace(/[^\d+]/g, "")}`}
                className="card flex items-center gap-3 p-4 text-sm transition-colors hover:border-line-strong"
              >
                <Phone className="size-5 text-brand" aria-hidden />
                <span dir="ltr">{settings.phone}</span>
              </a>
            )}
            {whatsapp && (
              <a
                href={`https://wa.me/${whatsapp}`}
                target="_blank"
                rel="noreferrer"
                className="card flex items-center gap-3 p-4 text-sm transition-colors hover:border-line-strong"
              >
                <MessageCircle className="size-5 text-success" aria-hidden />
                واتساب
              </a>
            )}
            {settings.email && (
              <a
                href={`mailto:${settings.email}`}
                className="card flex items-center gap-3 p-4 text-sm transition-colors hover:border-line-strong"
              >
                <Mail className="size-5 text-brand" aria-hidden />
                {settings.email}
              </a>
            )}
            {settings.address && (
              <div className="card flex items-start gap-3 p-4 text-sm">
                <MapPin className="mt-0.5 size-5 shrink-0 text-brand" aria-hidden />
                <span>{settings.address}</span>
              </div>
            )}
          </div>

          <div className="mt-6 flex gap-2">
            {settings.facebook && (
              <a
                href={settings.facebook}
                target="_blank"
                rel="noreferrer"
                className="btn-secondary"
                aria-label="فيسبوك"
              >
                <FacebookIcon className="size-4" />
                فيسبوك
              </a>
            )}
            {settings.instagram && (
              <a
                href={settings.instagram}
                target="_blank"
                rel="noreferrer"
                className="btn-secondary"
                aria-label="إنستجرام"
              >
                <InstagramIcon className="size-4" />
                إنستجرام
              </a>
            )}
          </div>
        </div>

        <div className="card p-6 sm:p-8">
          <h2 className="text-xl font-semibold">قبل أن تراسلنا</h2>
          <p className="mt-2 text-sm leading-7 text-ink-secondary">
            كلما كانت التفاصيل أوضح، كان عرض السعر أدق. أرسل لنا:
          </p>
          <ul className="mt-4 space-y-3 text-sm text-ink-secondary">
            {[
              "نوع المطبوعات والمقاس.",
              "الورق أو الخامة المطلوبة إن كنت تعرفها.",
              "الكمية التقريبية.",
              "التشطيب المطلوب (قص، تغليف، سلوفان…).",
              "ملف التصميم أو مرجع بصري إن وجد.",
            ].map((item) => (
              <li key={item} className="flex gap-2">
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-accent-cyan" aria-hidden />
                {item}
              </li>
            ))}
          </ul>
          <div className="mt-6 rounded-lg bg-surface-muted p-4 text-xs leading-6 text-ink-muted">
            لا ننشر أرقاماً أو عناوين غير مؤكدة. إن لم تظهر بيانات تواصل، استخدم
            نموذج عرض السعر — وهو الطريقة المتاحة حالياً للوصول إلينا.
          </div>
        </div>
      </div>
    </div>
  );
}
