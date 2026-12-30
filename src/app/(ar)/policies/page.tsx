import { egp } from "@/lib/client";
import { StoreFrame } from "@/components/v2/storefront";
import { PayAndDeliver } from "@/components/v2/trust";
import { WhatsAppLeadLink } from "@/components/whatsapp-lead-link";
import { publicCatalogForState } from "@/lib/pricing";
import { whatsappUrl } from "@/lib/whatsapp-order";
import { shellCatalog } from "@/lib/listing";
import { readState } from "@/lib/storage";
import { isStaging } from "@/lib/staging";
import { readTracking, toolNames } from "@/lib/tracking/settings";
export const dynamic = "force-dynamic";
import {pageInfo} from '@/lib/discoverability';
export const metadata = pageInfo('/policies','الشحن وسياسة الطلبات','إزاي بيتأكد طلبك في مطبعتي، والشحن حسب محافظتك، والتعديل أو الإلغاء قبل الطباعة، وبنستخدم بياناتك وملفاتك في إيه.');
export default async function Policies() {
  const state = await readState();
  const catalog = shellCatalog(publicCatalogForState(state));
  const { consent } = readTracking(state.tracking), tools = isStaging() ? [] : toolNames(readTracking(state.tracking));
  // VIS-03: WhatsApp-only, no COD / bank-transfer promises on the site;
  // never render a legacy owner note that promises otherwise.
  const policyNote = catalog.settings.policyNote
    .split(/\n+/)
    .filter((line) => !/الدفع عند الاستلام|تحويل بنكي|cash on delivery|bank transfer/i.test(line))
    .join("\n")
    .trim();
  return (
    <StoreFrame catalog={catalog}>
      <article className="panel reading stack">
        <h1 className="page-title">الشحن وسياسة الطلبات</h1>
        <h2>مراجعة وتنفيذ الطلب</h2>
        <p>
          الطلب بيتراجع قبل الإنتاج. ما بنبدأش الطباعة غير بعد اعتماد التصميم
          والمواصفات. ميعاد التسليم بيتأكد معاك بعد المراجعة.
        </p>
        <div id="pay"><PayAndDeliver catalog={catalog} page="policies" /></div>
        <h2>الشحن</h2>
        {policyNote && <p className="whitespace">{policyNote}</p>}
        <p>{catalog.shipping.length > 0
          ? "دي تكلفة الشحن حسب المكان. موعد التسليم بيتأكد معاك على واتساب."
          : "تكلفة الشحن وموعد التسليم بيتأكدوا معاك على واتساب حسب المحافظة والطلب."}</p>
        {catalog.shipping.length > 0 && (
          <ul>
            {catalog.shipping.map((item) => (
              <li key={item.id}>
                {item.name}: {Number(item.fee) > 0 ? <bdi>{item.fee} جنيه</bdi> : "مجاني"}.
              </li>
            ))}
          </ul>
        )}
        {Number(catalog.settings.freeShippingFrom) > 0 && catalog.shipping.some((item) => Number(item.fee) > 0) && (
          <p>الشحن مجاني للمحافظات دي لما المطبوعات توصل <bdi>{egp(catalog.settings.freeShippingFrom)}</bdi>.</p>
        )}
        <h2>تأكيد الطلب</h2>
        <p>
          الطلب والتأكيد بيتموا على واتساب: اختار منتجك ومواصفاتك، وابعت الطلب
          برسالة جاهزة، وهنأكد معاك السعر والتنفيذ وموعد التسليم هناك.
        </p>
        <h2>ملف التصميم</h2>
        <p>
          ابعت أعلى جودة عندك، والأفضل PDF. راجع الأسماء والأرقام والتواريخ كويس قبل ما تعتمد التصميم،
          لأننا بنطبع النسخة اللي اعتمدتها.
        </p>
        <h2>فرق الألوان</h2>
        <p>
          الشاشة بتنوّر والورق لأ، فاللون المطبوع ممكن يطلع مختلف شوية عن اللي شايفه على الموبايل أو الكمبيوتر.
          لو فيه لون لازم يطلع بدرجة معينة، قولنا عليه قبل الطباعة.
        </p>
        <h2>تعديل أو إلغاء</h2>
        <p>
          تواصل معانا قبل دخول الطلب الإنتاج لو محتاج تعديل أو إلغاء. المطبوعات
          المخصصة بتحتاج مراجعة حسب مرحلة التنفيذ.
        </p>
        <h2>عيوب الطباعة وإعادة الطباعة</h2>
        <p className="whitespace">{catalog.settings.reprintNote ||
          "لو لقيت عيب في الطباعة أو نقص في الكمية، احتفظ بالمطبوعات وصوّرها بوضوح وابعت الصور على واتساب مع كود الطلب. بنراجعها ونتفق معاك على الحل."}</p>
        {catalog.settings.whatsapp && (
          <div className="row">
            <WhatsAppLeadLink className="button whatsapp" href={whatsappUrl(catalog.settings.whatsapp, "أهلًا مطبعتي، محتاج أعدّل أو ألغي طلب.")} lead={{ origin: "contact", notes: "العميل محتاج يعدّل أو يلغي طلب" }}>تواصل واتساب</WhatsAppLeadLink>
            <a className="button secondary" href="/track">تتبع طلبك</a>
          </div>
        )}
        <h2 id="privacy">بياناتك وملفاتك</h2>
        <p>
          بنستخدم بيانات التواصل والعنوان لتنفيذ الطلب. الملفات خاصة، والوصول
          ليها مقتصر على فريق التنفيذ المصرّح له. احتفظ برمز التتبّع لنفسك وما تشاركهوش مع حد.
        </p>
        <p>بنعدّ الزيارات وكل منتج اتفتح كام مرة، أرقام مجمّعة بس: من غير ما نسجّل مين فتح، ولا نحط حاجة على جهازك.</p>
        {tools.length > 0 && (
          <p>
            عشان نعرف الإعلانات بتجيب نتيجة، بنستخدم كوكيز وأدوات قياس من: {tools.join("، ")}.{" "}
            {consent.mode === "ask" ? "مش بتشتغل غير لما توافق" : "تقدر توقفها"}، وتغيّر رأيك في أي وقت من «اختيارات الكوكيز» في آخر الصفحة.
            بيوصلها الصفحات والمنتجات اللي شفتها، ونوع المتصفح وعنوان الإنترنت، وقيمة الطلب، ومع الطلب رقم موبايلك بعد تشفيره. اسمك وعنوانك وملفاتك ما بيتبعتوش.
            رقم الضغطة على الإعلان بيتمسح بعد <bdi>{consent.keepDays}</bdi> يوم.
          </p>
        )}
      </article>
    </StoreFrame>
  );
}
