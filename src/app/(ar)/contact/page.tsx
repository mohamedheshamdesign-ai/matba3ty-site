import Link from "next/link";
import { StagingMessage } from "@/components/staging-message";
import { SocialLinks } from "@/components/v2/social-links";
import { StoreFrame } from "@/components/v2/storefront";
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
  const { whatsapp, email, address } = catalog.settings;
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
        {address && <p><strong>العنوان: </strong>{address}</p>}
        <StagingMessage channel="whatsapp" />
        <StagingMessage channel="email" />
        {email && (
          <p><strong>البريد: </strong><a className="text-link email-link" href={`mailto:${email}`}>{email}</a></p>
        )}
        <h2>تابعنا</h2>
        <SocialLinks />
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
