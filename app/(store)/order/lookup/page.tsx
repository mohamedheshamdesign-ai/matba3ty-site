import type { Metadata } from "next";
import Link from "next/link";
import { Search } from "lucide-react";
import { lookupOrder } from "./actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "متابعة طلب",
  robots: { index: false, follow: false },
};

const ERRORS: Record<string, string> = {
  invalid: "لم نجد طلباً بهذا الرقم مع رقم الهاتف المدخل. تأكد من البيانات.",
  missing: "أدخل رقم الطلب ورقم الهاتف.",
  rate: "محاولات كثيرة. انتظر قليلاً ثم حاول مرة أخرى.",
};

export default async function LookupPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const errorCode = Array.isArray(params.error) ? params.error[0] : params.error;

  return (
    <div className="container-page py-14 sm:py-20">
      <div className="card mx-auto max-w-lg p-6 sm:p-8">
        <span className="flex size-11 items-center justify-center rounded-lg bg-surface-muted text-brand">
          <Search className="size-5" aria-hidden />
        </span>
        <h1 className="mt-4 text-2xl font-semibold">متابعة طلب</h1>
        <p className="mt-2 text-sm leading-7 text-ink-secondary">
          أدخل رقم الطلب ورقم الهاتف المستخدم عند الطلب للوصول إلى التفاصيل
          ورفع ملفات التصميم.
        </p>

        {errorCode && ERRORS[errorCode] && (
          <p className="mt-4 rounded-md border border-danger/20 bg-danger/5 p-3 text-sm text-danger" role="alert">
            {ERRORS[errorCode]}
          </p>
        )}

        <form action={lookupOrder} className="mt-5 space-y-4">
          <div>
            <label className="label" htmlFor="number">
              رقم الطلب
            </label>
            <input
              id="number"
              name="number"
              className="field"
              placeholder="MTB-20261031-XXXXX"
              required
              maxLength={40}
              autoComplete="off"
              dir="ltr"
            />
          </div>
          <div>
            <label className="label" htmlFor="phone">
              رقم الهاتف
            </label>
            <input
              id="phone"
              name="phone"
              className="field"
              required
              maxLength={30}
              inputMode="tel"
              autoComplete="tel"
              dir="ltr"
            />
          </div>
          <button type="submit" className="btn-primary w-full">
            عرض الطلب
          </button>
        </form>

        <p className="mt-4 text-xs text-ink-muted">
          هل أرسلت طلب عرض سعر؟{" "}
          <Link href="/quote" className="text-brand underline">
            اطلب عرض سعر جديد
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
