import Link from "next/link";
import { StoreFrame } from "@/components/store";
import { publicCatalogForState } from "@/lib/pricing";
import { readState } from "@/lib/storage";
export const dynamic = "force-dynamic";
import {pageInfo} from '@/lib/discoverability';
export const metadata = pageInfo('/policies','الشحن وسياسة الطلبات','راجع خيارات الشحن وتكلفته حسب المحافظة، وخطوات تأكيد الطلب واعتماد الملف قبل التنفيذ.');
export default async function Policies() {
  const catalog = publicCatalogForState(await readState());
  return (
    <StoreFrame catalog={catalog}>
      <article className="panel reading stack">
        <h1 className="page-title">الشحن وسياسة الطلبات</h1>
        <h2>مراجعة وتنفيذ الطلب</h2>
        <p>
          الطلب بيتراجع قبل الإنتاج. ما بنبدأش الطباعة غير بعد اعتماد التصميم
          والمواصفات. ميعاد التسليم بيتأكد معاك بعد المراجعة.
        </p>
        <h2>الشحن</h2>
        {catalog.settings.policyNote && (
          <p className="whitespace">{catalog.settings.policyNote}</p>
        )}
        {!catalog.shipping.length && <p>الشحن غير متاح حاليًا.</p>}
        {catalog.shipping.length > 0 && (
          <ul>
            {catalog.shipping.map((item) => (
              <li key={item.id}>
                {item.name}: {item.fee} جنيه.
              </li>
            ))}
          </ul>
        )}
        <h2>تأكيد الطلب</h2>
        <p>
          مفيش دفع أونلاين. بعد تأكيد الطلب على الموقع، ابعته لخدمة العملاء
          على واتساب من زرار الإرسال اللي هيظهر لك، وهيتم تأكيد الطلب معاك هناك.
        </p>
        <h2>تعديل أو إلغاء</h2>
        <p>
          تواصل معانا قبل دخول الطلب الإنتاج لو محتاج تعديل أو إلغاء. المطبوعات
          المخصصة بتحتاج مراجعة حسب مرحلة التنفيذ. لو في عيب طباعة، احتفظ
          بالمطبوعات وصور واضحة وتواصل مع الإدارة.
        </p>
        {catalog.settings.whatsapp && (
          <div className="row">
            <a className="button" href={`https://wa.me/${catalog.settings.whatsapp}?text=${encodeURIComponent("أهلًا مطبعتي، محتاج أعدّل أو ألغي طلب.")}`} target="_blank" rel="noopener noreferrer">تواصل واتساب</a>
            <Link className="button secondary" href="/track">تتبع طلبك</Link>
          </div>
        )}
        <h2>بياناتك وملفاتك</h2>
        <p>
          بنستخدم بيانات التواصل والعنوان لتنفيذ الطلب. الملفات خاصة، والوصول
          ليها مقتصر على فريق التنفيذ المصرّح له. احتفظ برمز التتبّع لنفسك وما تشاركهوش مع حد.
        </p>
      </article>
    </StoreFrame>
  );
}
