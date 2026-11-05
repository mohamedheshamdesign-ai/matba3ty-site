import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, FileUp, MessagesSquare, Timer } from "lucide-react";
import { QuoteForm } from "@/components/quote-form";
import { listProducts } from "@/lib/catalog";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "طلب عرض سعر",
  description:
    "أرسل تفاصيل مطبوعاتك وملفاتك، وسنراجع الطلب ونرسل عرض سعر واضح قبل التنفيذ.",
};

export default async function QuotePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const requested = Array.isArray(params.product) ? params.product[0] : params.product;
  const allProducts = listProducts({ limit: 200 });
  const products = allProducts.map((product) => ({
    id: product.id,
    name: product.name_ar,
  }));
  const initialProductId = products.some((product) => product.id === requested)
    ? requested
    : undefined;
  const productSlug = Array.isArray(params.slug) ? params.slug[0] : params.slug;
  const initial = productSlug
    ? allProducts.find((product) => product.slug === productSlug)
    : undefined;

  return (
    <div className="container-page py-10 sm:py-14">
      <nav className="text-xs text-ink-muted" aria-label="مسار التنقل">
        <Link href="/" className="hover:text-brand">
          الرئيسية
        </Link>
        <span className="mx-2">/</span>
        <span className="text-ink-secondary">طلب عرض سعر</span>
      </nav>

      <div className="mt-3 max-w-2xl">
        <h1 className="text-3xl font-semibold">اطلب عرض سعر</h1>
        <p className="mt-2 text-sm leading-7 text-ink-secondary">
          كل مطبوع له عوامل تؤثر على السعر: المقاس، الخامة، الكمية، والتشطيب.
          أرسل تفاصيلك وسنراجعها ثم نرسل عرض سعر مؤكد — بدون أرقام تقديرية.
        </p>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-[1.3fr_0.7fr]">
        <QuoteForm
          products={products}
          initialProductId={initialProductId ?? initial?.id}
        />

        <aside className="space-y-4">
          <div className="card p-5">
            <h2 className="text-base font-semibold">ماذا يحدث بعد الإرسال؟</h2>
            <ol className="mt-3 space-y-3 text-sm">
              {[
                { icon: FileUp, title: "نستلم تفاصيلك", text: "نراجع الملفات والمقاسات والكمية." },
                { icon: MessagesSquare, title: "نتواصل معك", text: "لو احتجنا توضيحاً أو بديلاً مناسباً." },
                { icon: CheckCircle2, title: "عرض سعر واضح", text: "تستلم العرض وتوافق قبل بدء التنفيذ." },
              ].map((step) => (
                <li key={step.title} className="flex gap-3">
                  <step.icon className="mt-0.5 size-4 shrink-0 text-accent-cyan" aria-hidden />
                  <div>
                    <p className="font-medium">{step.title}</p>
                    <p className="text-xs leading-5 text-ink-muted">{step.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <div className="rounded-lg border border-line bg-surface-muted p-4">
            <p className="flex items-center gap-2 text-sm font-semibold text-brand">
              <Timer className="size-4" aria-hidden />
              ملاحظة
            </p>
            <p className="mt-1 text-xs leading-6 text-ink-secondary">
              مدة الرد ومواعيد التنفيذ تُؤكد معك حسب نوع العمل والكمية. لا ننشر
              مواعيد غير مؤكدة.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
