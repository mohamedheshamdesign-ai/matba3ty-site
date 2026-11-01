import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4 py-16">
      <div className="card max-w-lg p-8 text-center">
        <p className="text-sm font-semibold text-accent-cyan">404</p>
        <h1 className="mt-2 text-3xl font-semibold">الصفحة غير موجودة</h1>
        <p className="mt-3 text-sm leading-7 text-ink-secondary">
          قد يكون الرابط قديماً أو تم نقل الصفحة. يمكنك العودة للرئيسية أو
          تصفح المنتجات.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Link href="/" className="btn-primary">
            الرئيسية
          </Link>
          <Link href="/products" className="btn-secondary">
            المنتجات
          </Link>
          <Link href="/quote" className="btn-ghost">
            عرض سعر
          </Link>
        </div>
      </div>
    </div>
  );
}
