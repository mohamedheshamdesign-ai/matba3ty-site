import Link from "next/link";
import { StagingMessage } from "@/components/staging-message";
import { StoreFrame } from "@/components/store";
import { publicCatalogForState } from "@/lib/pricing";
import { readState } from "@/lib/storage";
export const dynamic = "force-dynamic";
import {pageInfo} from '@/lib/discoverability';
export const metadata = pageInfo('/contact','تواصل مع المطبعة','طرق التواصل المتاحة لمراجعة مواصفات الطباعة أو الاستفسار عن عرض سعر وطلب سابق.');
export default async function Contact() {
  const catalog = publicCatalogForState(await readState());
  const { whatsapp, email, address } = catalog.settings;
  return (
    <StoreFrame catalog={catalog}>
      <article className="reading stack">
        <h1 className="page-title">تواصل مع المطبعة</h1>
        {catalog.requestsOpen ? <><p>لو بتسأل عن شغل جديد، ابعت نوع المطبوعات والكمية والمحافظة وأي موعد مهم. تقدر تطلب تسعير لأكتر من منتج حتى لو مش معاك التصميم.</p>
          <Link className="button" href="/quote">اطلب عرض سعر</Link></>
          : <div className="notice stack" role="status"><p>استقبال طلبات الطباعة متوقف مؤقتًا. تقدر تتصفح المنتجات ومتابعة طلباتك السابقة.</p><Link className="button secondary" href="/#products">تصفح المطبوعات</Link></div>}
        {address && <p><strong>العنوان: </strong>{address}</p>}
        <StagingMessage channel="whatsapp" />
        <StagingMessage channel="email" />
        {whatsapp && (
          <>
            <a className="button secondary" href={`https://wa.me/${whatsapp}`}>
              {catalog.requestsOpen ? "راسلنا على واتساب" : "راسلنا على واتساب بخصوص طلب سابق"}
            </a>
            <p className="muted">رقم واتساب المطبعة: <bdi dir="ltr">+{whatsapp}</bdi></p>
          </>
        )}
        {email && (
          <p><strong>البريد: </strong><a className="text-link email-link" href={`mailto:${email}`}>{email}</a></p>
        )}
        {!email && !whatsapp && <p>التواصل المباشر غير متاح حاليًا.</p>}
        <h2>عندك طلب أو عرض سعر؟</h2>
        <p>استخدم الرقم ورمز التتبّع في صفحة المتابعة عشان تشوف آخر تحديث. خليك محتفظ بالرمز لنفسك، وما تبعتش ملفات خاصة في رسالة عامة. تأكيد الطلبات بيتم مع خدمة العملاء على واتساب، ومفيش دفع أونلاين.</p>
        <Link className="text-link" href="/track">
          تتبّع طلبك وراجع التصميم
        </Link>
      </article>
    </StoreFrame>
  );
}
