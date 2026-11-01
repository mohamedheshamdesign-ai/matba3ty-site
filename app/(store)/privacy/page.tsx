import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "سياسة الخصوصية",
  description: "كيف نتعامل مع بياناتك وملفات التصميم في مطبعتي.",
};

export default function PrivacyPage() {
  return (
    <div className="container-page py-12 sm:py-16">
      <div className="prose-ar mx-auto max-w-3xl">
        <h1 className="text-3xl font-semibold">سياسة الخصوصية</h1>
        <p className="mt-3 text-sm text-ink-muted">آخر تحديث: أكتوبر 2026</p>

        <h2 className="mt-8 text-xl font-semibold">البيانات التي نجمعها</h2>
        <p className="mt-2 text-sm">
          عند إرسال طلب أو طلب عرض سعر، نحتفظ بالاسم ورقم الهاتف والبريد
          الإلكتروني (إن أدخلته) والعنوان والملاحظات وتفاصيل الطلب. نحتفظ أيضاً
          بالملفات التي ترفعها لتنفيذ العمل.
        </p>

        <h2 className="mt-6 text-xl font-semibold">كيف نستخدم البيانات</h2>
        <p className="mt-2 text-sm">
          نستخدم البيانات لمراجعة الطلب، التواصل معك، حساب السعر على الخادم،
          تنفيذ العمل، ومتابعة الطلبات. لا نبيع بياناتك أو نشاركها لأغراض
          تسويقية مع أطراف أخرى.
        </p>

        <h2 className="mt-6 text-xl font-semibold">ملفات التصميم</h2>
        <p className="mt-2 text-sm">
          تُحفظ الملفات في تخزين خاص غير متاح للعامة، ولا يمكن تحميلها إلا من
          خلال جلسة مصرح لها أو لوحة الإدارة. نستخدمها فقط لتنفيذ طلبك.
        </p>

        <h2 className="mt-6 text-xl font-semibold">ملفات تعريف الارتباط</h2>
        <p className="mt-2 text-sm">
          نستخدم كوكيز ضرورية لتشغيل السلة والجلسات والوصول إلى تفاصيل الطلب.
          هذه الكوكيز موقعة وHttpOnly، ولا نستخدمها للإعلانات.
        </p>

        <h2 className="mt-6 text-xl font-semibold">مدة الاحتفاظ</h2>
        <p className="mt-2 text-sm">
          نحتفظ ببيانات الطلبات والملفات للمدة اللازمة لمتابعة العمل والمتطلبات
          المحاسبية. يمكنك طلب مراجعة أو حذف بياناتك بالتواصل معنا، مع مراعاة أي
          التزامات قانونية.
        </p>

        <h2 className="mt-6 text-xl font-semibold">التواصل</h2>
        <p className="mt-2 text-sm">
          لأي استفسار عن الخصوصية، استخدم بيانات التواصل المنشورة في صفحة «تواصل
          معنا»، أو أرسل طلباً من صفحة عرض السعر.
        </p>
      </div>
    </div>
  );
}
