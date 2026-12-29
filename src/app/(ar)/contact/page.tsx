import Link from "next/link";
import { StagingMessage } from "@/components/staging-message";
import { SocialLinks } from "@/components/v2/social-links";
import { StoreFrame } from "@/components/v2/storefront";
import { PayAndDeliver } from "@/components/v2/trust";
import { WhatsAppLeadLink } from "@/components/whatsapp-lead-link";
import { publicCatalogForState } from "@/lib/pricing";
import { whatsappUrl } from "@/lib/whatsapp-order";
import { shellCatalog } from "@/lib/listing";
import { readState } from "@/lib/storage";
export const dynamic = "force-dynamic";
import {pageData,pageInfo} from '@/lib/discoverability';
const contact = 'كلم مطبعتي على واتساب بنوع المطبوعات والكمية ومحافظتك، حتى لو مش معاك تصميم، وتابع طلبك السابق أو عرض السعر من الموقع.';
export const metadata = pageInfo('/contact','تواصل معانا على واتساب',contact);
export default async function Contact() {
  const catalog = shellCatalog(publicCatalogForState(await readState()));
  const { whatsapp, email, address, mapUrl, hours, phone, registration } = catalog.settings;
  return (
    <StoreFrame catalog={catalog}>
      <script type="application/ld+json" dangerouslySetInnerHTML={pageData('ContactPage','/contact','تواصل مع مطبعتي',contact)} />
      <article className="reading stack">
        <h1 className="page-title">تواصل مع مطبعتي</h1>
        {catalog.requestsOpen ? <p>لو بتسأل عن شغل جديد، ابعت لنا نوع المطبوعات والكمية والمحافظة، حتى لو مش معاك تصميم.</p>
          : <p>كلمنا على واتساب بنوع المطبوعات والكمية، وهنأكد السعر والتنفيذ معاك هناك.</p>}
        {whatsapp && (
          <>
            <WhatsAppLeadLink className="button whatsapp" href={whatsappUrl(whatsapp, "أهلًا مطبعتي، عندي استفسار عن الطباعة.")} lead={{ origin: "contact" }}>
              راسلنا على واتساب
            </WhatsAppLeadLink>
            <p className="muted">رقم واتساب المطبعة: <bdi dir="ltr">+{whatsapp}</bdi></p>
          </>
        )}
        {catalog.requestsOpen && <Link className="button secondary" href="/quote">اطلب عرض سعر</Link>}
        {(address || mapUrl) && (
          <p><strong>العنوان: </strong>{address}{address && mapUrl && " "}
            {mapUrl && <a className="text-link" href={mapUrl} target="_blank" rel="noopener noreferrer">افتح المكان على الخريطة</a>}</p>
        )}
        {hours && <p><strong>مواعيد العمل: </strong>{hours}</p>}
        {phone && <p><strong>تليفون: </strong><a className="text-link" href={`tel:${phone.replace(/[ -]/g, "")}`}><bdi dir="ltr">{phone}</bdi></a></p>}
        {registration && <p><strong>بيانات السجل: </strong>{registration}</p>}
        <StagingMessage channel="whatsapp" />
        <StagingMessage channel="email" />
        {email && (
          <p><strong>البريد: </strong><a className="text-link email-link" href={`mailto:${email}`}>{email}</a></p>
        )}
        <PayAndDeliver catalog={catalog} />
        <h2>تابعنا</h2>
        <SocialLinks />
        {!email && !whatsapp && <p>التواصل المباشر غير متاح حاليًا.</p>}
        <h2>عندك طلب أو عرض سعر؟</h2>
        <p>استخدم الرقم ورمز التتبّع في صفحة المتابعة عشان تشوف آخر تحديث. خليك محتفظ بالرمز لنفسك، وما تبعتش ملفات خاصة في رسالة عامة.</p>
        <a className="text-link" href="/track">
          تتبّع طلبك وراجع التصميم
        </a>
      </article>
    </StoreFrame>
  );
}
