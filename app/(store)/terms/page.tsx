import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "الشروط والأحكام",
  description: "شروط استخدام موقع مطبعتي وطلب المطبوعات وعروض السعر.",
};

export default function TermsPage() {
  return (
    <div className="container-page py-12 sm:py-16">
      <div className="prose-ar mx-auto max-w-3xl">
        <h1 className="text-3xl font-semibold">الشروط والأحكام</h1>
        <p className="mt-3 text-sm text-ink-muted">آخر تحديث: أكتوبر 2026</p>

        <h2 className="mt-8 text-xl font-semibold">عروض السعر</h2>
        <p className="mt-2 text-sm">
          الأسعار المعروضة للطلب المباشر تُحسب على الخادم حسب الاختيارات
          المتاحة. المنتجات التي تحتاج مراجعة تظهر كطلب عرض سعر، ويصبح السعر
          نهائياً بعد تأكيدنا للتفاصيل وموافقتك على العرض.
        </p>

        <h2 className="mt-6 text-xl font-semibold">الملفات والمحتوى</h2>
        <p className="mt-2 text-sm">
          أنت مسؤول عن امتلاك حقوق استخدام الملفات والصور التي ترسلها. نراجع
          الملفات فنيّاً قبل الطباعة، لكن لا نتحمل مسؤولية أخطاء التصميم أو
          المحتوى الواردة من العميل بعد اعتماده.
        </p>

        <h2 className="mt-6 text-xl font-semibold">التنفيذ والتسليم</h2>
        <p className="mt-2 text-sm">
          تبدأ الأعمال بعد اعتماد العرض والملفات. تُؤكد مواعيد التنفيذ والتسليم
          معك حسب نوع العمل والكمية. أي تغيير بعد الاعتماد قد يغيّر السعر أو
          الموعد.
        </p>

        <h2 className="mt-6 text-xl font-semibold">الدفع</h2>
        <p className="mt-2 text-sm">
          الدفع حالياً يدوي ويُنسق معك بعد مراجعة الطلب. لا يتم تحصيل أي مبلغ
          تلقائياً من الموقع. أي عربون أو تقسيم للدفع يتم الاتفاق عليه بشكل
          منفصل قبل التنفيذ.
        </p>

        <h2 className="mt-6 text-xl font-semibold">الإلغاء</h2>
        <p className="mt-2 text-sm">
          يمكن مناقشة الإلغاء قبل بدء التنفيذ. بعد بدء الطباعة أو شراء الخامات
          قد تترتب تكاليف حسب حالة العمل، وتُوضح لك قبل أي خصم.
        </p>

        <h2 className="mt-6 text-xl font-semibold">التواصل</h2>
        <p className="mt-2 text-sm">
          لأي استفسار عن هذه الشروط، تواصل معنا عبر القنوات المنشورة في الموقع
          أو من خلال صفحة عرض السعر.
        </p>
      </div>
    </div>
  );
}
