import Link from "next/link";
import { AlertTriangle, Save, ShieldCheck } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { saveSettingsAction } from "./actions";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  siteName: "اسم الموقع مطلوب.",
  email: "البريد الإلكتروني غير صالح.",
  shipping: "إعدادات الشحن غير صالحة. استخدم أرقاماً بحد أقصى منزلتين عشريتين.",
  currency: "العملة غير مدعومة.",
  prefix: "بادئة رقم الطلب يجب أن تكون 2-8 حروف إنجليزية أو أرقام.",
  percent: "النسب يجب أن تكون بين 0 و100.",
  facebook: "رابط فيسبوك يجب أن يبدأ بـ http أو https.",
  instagram: "رابط إنستجرام يجب أن يبدأ بـ http أو https.",
};

export default async function AdminSettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdmin();
  const settings = getSettings();
  const query = await searchParams;
  const error = Array.isArray(query.error) ? query.error[0] : query.error;
  const saved = Array.isArray(query.saved) ? query.saved[0] : query.saved;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">الإعدادات</h1>
        <p className="mt-1 text-sm text-ink-secondary">
          محتوى الموقع وبيانات التواصل وسياسات الشحن والدفع.
        </p>
      </div>

      {saved && (
        <p className="rounded-md border border-success/20 bg-success/5 p-3 text-sm text-success">
          تم حفظ الإعدادات.
        </p>
      )}
      {error && ERRORS[error] && (
        <p className="rounded-md border border-danger/20 bg-danger/5 p-3 text-sm text-danger">
          {ERRORS[error]}
        </p>
      )}

      <form action={saveSettingsAction} className="space-y-6">
        <section className="card p-5">
          <h2 className="text-base font-semibold">هوية الموقع</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="siteName" className="label">اسم الموقع</label>
              <input id="siteName" name="siteName" className="field" required maxLength={80} defaultValue={settings.siteName} />
            </div>
            <div>
              <label htmlFor="tagline" className="label">الشعار النصي</label>
              <input id="tagline" name="tagline" className="field" maxLength={120} defaultValue={settings.tagline} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="siteDescription" className="label">وصف الموقع</label>
              <textarea id="siteDescription" name="siteDescription" className="field" maxLength={400} defaultValue={settings.siteDescription} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="announcement" className="label">شريط الإعلان</label>
              <input id="announcement" name="announcement" className="field" maxLength={160} defaultValue={settings.announcement} />
            </div>
          </div>
        </section>

        <section className="card p-5">
          <h2 className="text-base font-semibold">الصفحة الرئيسية</h2>
          <div className="mt-4 grid gap-4">
            <div>
              <label htmlFor="homepageHeroTitle" className="label">العنوان الرئيسي</label>
              <input id="homepageHeroTitle" name="homepageHeroTitle" className="field" maxLength={160} defaultValue={settings.homepageHeroTitle} />
            </div>
            <div>
              <label htmlFor="homepageHeroText" className="label">النص التعريفي</label>
              <textarea id="homepageHeroText" name="homepageHeroText" className="field" maxLength={600} defaultValue={settings.homepageHeroText} />
            </div>
          </div>
        </section>

        <section className="card p-5">
          <h2 className="text-base font-semibold">التواصل</h2>
          <p className="mt-1 text-xs text-ink-muted">
            اترك أي حقل فارغاً إذا لم يكن مؤكداً. لا نعرض بيانات وهمية.
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="phone" className="label">الهاتف</label>
              <input id="phone" name="phone" className="field" maxLength={40} defaultValue={settings.phone} dir="ltr" />
            </div>
            <div>
              <label htmlFor="whatsapp" className="label">واتساب (أرقام فقط مع كود الدولة)</label>
              <input id="whatsapp" name="whatsapp" className="field" maxLength={30} defaultValue={settings.whatsapp} dir="ltr" />
            </div>
            <div>
              <label htmlFor="email" className="label">البريد الإلكتروني</label>
              <input id="email" name="email" type="email" className="field" maxLength={254} defaultValue={settings.email} dir="ltr" />
            </div>
            <div>
              <label htmlFor="address" className="label">العنوان</label>
              <input id="address" name="address" className="field" maxLength={300} defaultValue={settings.address} />
            </div>
            <div>
              <label htmlFor="facebook" className="label">رابط فيسبوك</label>
              <input id="facebook" name="facebook" className="field" maxLength={300} defaultValue={settings.facebook} dir="ltr" />
            </div>
            <div>
              <label htmlFor="instagram" className="label">رابط إنستجرام</label>
              <input id="instagram" name="instagram" className="field" maxLength={300} defaultValue={settings.instagram} dir="ltr" />
            </div>
          </div>
        </section>

        <section className="card p-5">
          <h2 className="text-base font-semibold">الشحن والدفع</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="shippingMode" className="label">طريقة الشحن</label>
              <select id="shippingMode" name="shippingMode" className="field" defaultValue={settings.shippingMode || "quote"}>
                <option value="quote">يُحدد بعد المراجعة (الافتراضي الآمن)</option>
                <option value="flat">قيمة ثابتة مؤكدة</option>
              </select>
            </div>
            <div>
              <label htmlFor="shippingFlat" className="label">قيمة الشحن الثابتة</label>
              <input id="shippingFlat" name="shippingFlat" className="field" inputMode="decimal" maxLength={20} defaultValue={settings.shippingFlat} dir="ltr" />
            </div>
            <div>
              <label htmlFor="freeShippingFrom" className="label">شحن مجاني بدءاً من</label>
              <input id="freeShippingFrom" name="freeShippingFrom" className="field" inputMode="decimal" maxLength={20} defaultValue={settings.freeShippingFrom} dir="ltr" />
              <p className="hint">اتركه فارغاً لتعطيل حد الشحن المجاني.</p>
            </div>
            <div>
              <label htmlFor="currency" className="label">العملة</label>
              <select id="currency" name="currency" className="field" defaultValue={settings.currency || "EGP"}>
                <option value="EGP">جنيه مصري (EGP)</option>
                <option value="USD">دولار (USD)</option>
                <option value="SAR">ريال سعودي (SAR)</option>
                <option value="AED">درهم (AED)</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="paymentInstructions" className="label">تعليمات الدفع</label>
              <textarea id="paymentInstructions" name="paymentInstructions" className="field" maxLength={2000} defaultValue={settings.paymentInstructions} />
              <p className="hint">تظهر في صفحة إتمام الطلب وصفحة الطلب إذا كانت مؤكدة من المالك. لا تكتب بيانات دفع غير جاهزة.</p>
            </div>
            <div>
              <label htmlFor="depositEnabled" className="flex items-center gap-2 text-sm">
                <input id="depositEnabled" type="checkbox" name="depositEnabled" defaultChecked={settings.depositEnabled === "true"} />
                تفعيل العربون
              </label>
            </div>
            <div>
              <label htmlFor="depositPercent" className="label">نسبة العربون %</label>
              <input id="depositPercent" name="depositPercent" className="field" inputMode="numeric" maxLength={10} defaultValue={settings.depositPercent} dir="ltr" />
            </div>
          </div>
          <div className="mt-4 flex items-start gap-2 rounded-md border border-accent-gold/30 bg-accent-gold/5 p-3 text-xs leading-6 text-ink-secondary">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-accent-gold" aria-hidden />
            <p>
              القيم الافتراضية «شحن بعد المراجعة» و«دفع يدوي» لأننا لا نفترض
              سياسات غير مؤكدة. عند اختيار «قيمة ثابتة» يظهر الشحن في السلة
              وإتمام الطلب ويُضاف للإجمالي.
              <br />
              <strong>العربون غير موصول بصفحة الدفع بعد:</strong> حفظ الخيار هنا
              لا يطلب من العميل دفع عربون ولا يحسبه. لا تعتمد عليه في التحصيل.
            </p>
          </div>
        </section>

        <section className="card p-5">
          <h2 className="text-base font-semibold">إعدادات تشغيلية</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="orderPrefix" className="label">بادئة رقم الطلب</label>
              <input id="orderPrefix" name="orderPrefix" className="field" maxLength={10} defaultValue={settings.orderPrefix} dir="ltr" />
            </div>
            <div>
              <label htmlFor="lowMarginPct" className="label">حد الهامش المنخفض %</label>
              <input id="lowMarginPct" name="lowMarginPct" className="field" inputMode="numeric" maxLength={10} defaultValue={settings.lowMarginPct} dir="ltr" />
            </div>
          </div>
        </section>

        <div className="flex items-center gap-3">
          <button type="submit" className="btn-primary">
            <Save className="size-4" aria-hidden />
            حفظ الإعدادات
          </button>
          <Link href="/admin" className="btn-secondary">
            رجوع
          </Link>
        </div>
        <p className="flex items-center gap-2 text-xs text-ink-muted">
          <ShieldCheck className="size-3.5 text-success" aria-hidden />
          كل التغييرات تُسجل في سجل النشاط.
        </p>
      </form>
    </div>
  );
}
