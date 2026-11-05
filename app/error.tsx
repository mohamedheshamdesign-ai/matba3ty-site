"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function GlobalRouteError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4 py-16">
      <div className="card max-w-lg p-8 text-center">
        <p className="text-sm font-semibold text-accent-cyan">خطأ غير متوقع</p>
        <h1 className="mt-2 text-3xl font-semibold">حدثت مشكلة أثناء تحميل الصفحة</h1>
        <p className="mt-3 text-sm leading-7 text-ink-secondary">
          لم نتمكن من إكمال العملية. يمكنك المحاولة مرة أخرى، ولو استمرت المشكلة
          تواصل معنا من صفحة «تواصل معنا» أو أعد المحاولة لاحقاً.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <button type="button" onClick={() => retry()} className="btn-primary">
            إعادة المحاولة
          </button>
          <Link href="/" className="btn-secondary">
            الرئيسية
          </Link>
          <Link href="/contact" className="btn-ghost">
            تواصل معنا
          </Link>
        </div>
      </div>
    </div>
  );
}
