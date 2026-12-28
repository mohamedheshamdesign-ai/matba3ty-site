import { InstallGuidance } from "@/components/app-status";
import { StoreFrame } from "@/components/v2/storefront";
import { readState } from "@/lib/storage";
import { publicCatalogForState } from "@/lib/pricing";
import { shellCatalog } from "@/lib/listing";
export const dynamic = "force-dynamic";
import {pageInfo} from '@/lib/discoverability';
export const metadata = pageInfo('/install','تثبيت تطبيق مطبعتي','خطوات إضافة مطبعتي للشاشة الرئيسية على الموبايل والرجوع لتتبّع الطلبات وعروض الأسعار.');
export default async function Install() {
  return (
    <StoreFrame catalog={shellCatalog(publicCatalogForState(await readState()))}>
      <article className="panel reading stack">
        <h1 className="page-title">مطبعتي على شاشتك الرئيسية</h1>
        <p>
          افتح المطبوعات والسلة وتابع طلباتك من أيقونة واحدة. محتاج اتصال
          بالإنترنت للأسعار والملفات وإرسال الطلبات.
        </p>
        <InstallGuidance>
          <h2>آيفون وآيباد</h2>
          <p>
            افتح الموقع في سفاري، اضغط مشاركة، واختار إضافة إلى الشاشة الرئيسية.
            فعّل الفتح كتطبيق لو ظهر الاختيار.
          </p>
          <h2>أندرويد والكمبيوتر</h2>
          <p>
            افتح الموقع في كروم أو إيدج. استخدم زر التثبيت لو ظهر أو اختار تثبيت
            التطبيق من قائمة المتصفح. لو الخيار مش متاح، تقدر تستخدم الموقع من
            المتصفح.
          </p>
        </InstallGuidance>
        <p>
          احتفظ برقم الطلب ورمزه الخاص. التطبيق ممكن يفتح بجلسة مختلفة عن
          المتصفح.
        </p>
      </article>
    </StoreFrame>
  );
}
