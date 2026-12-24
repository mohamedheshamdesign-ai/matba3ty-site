import Link from "next/link";
import { StoreFrame } from "@/components/v2/storefront";
import { WhatsAppLeadLink } from "@/components/whatsapp-lead-link";
import { publicCatalogForState } from "@/lib/pricing";
import { readState } from "@/lib/storage";
export const dynamic = "force-dynamic";
import {pageInfo} from '@/lib/discoverability';
import { turnaroundFor, turnaroundLabel } from '@/lib/turnaround';
export const metadata = pageInfo('/policies','الشحن وسياسة الطلبات','راجع خيارات الشحن وتكلفته حسب المحافظة، وخطوات تأكيد الطلب واعتماد الملف قبل التنفيذ.');
export default async function Policies() {
  const catalog = publicCatalogForState(await readState());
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
        <h2>وقت التنفيذ</h2>
        <p>الكروت الشخصية تنفيذها 24–48 ساعة من اعتماد التصميم. باقي الأوقات دي مبدئية وبتتأكد معاك على واتساب قبل التنفيذ، وبتتحسب من اعتماد التصميم والمواصفات:</p>
        <ul>
          {catalog.categories.map((category) => (
            <li key={category.id}>
              {category.name}: {category.id === "flyers-brochures"
                ? `الفلاير يُؤكد على واتساب حسب الشغل، وباقي منتجات التصنيف ${turnaroundLabel(turnaroundFor({ categoryId: category.id }, category))}`
                : turnaroundLabel(turnaroundFor({ categoryId: category.id }, category))}
            </li>
          ))}
        </ul>
        <h2>الشحن</h2>
        {policyNote && <p className="whitespace">{policyNote}</p>}
        <p>الشحن وموعد التسليم يُتفق عليهما على واتساب حسب المحافظة والطلب.</p>
        {catalog.shipping.length > 0 && (
          <ul>
            {catalog.shipping.map((item) => (
              <li key={item.id}>
                {item.name}: <bdi>{item.fee} جنيه</bdi>.
              </li>
            ))}
          </ul>
        )}
        <h2>تأكيد الطلب</h2>
        <p>
          الطلب والتأكيد بيتموا على واتساب: اختار منتجك ومواصفاتك، وابعت الطلب
          برسالة جاهزة، وهنأكد معاك السعر والتنفيذ وموعد التسليم هناك.
          مفيش دفع أونلاين ومفيش دفع عند الاستلام على الموقع، وأي شروط دفع
          بتتفق عليها مع خدمة العملاء على واتساب قبل التنفيذ.
        </p>
        <h2>تعديل أو إلغاء</h2>
        <p>
          تواصل معانا قبل دخول الطلب الإنتاج لو محتاج تعديل أو إلغاء. المطبوعات
          المخصصة بتحتاج مراجعة حسب مرحلة التنفيذ. لو في عيب طباعة، احتفظ
          بالمطبوعات وصور واضحة وتواصل مع الإدارة.
        </p>
        {catalog.settings.whatsapp && (
          <div className="row">
            <WhatsAppLeadLink className="button whatsapp" href={`https://wa.me/${catalog.settings.whatsapp}?text=${encodeURIComponent("أهلًا مطبعتي، محتاج أعدّل أو ألغي طلب.")}`} lead={{ origin: "contact", notes: "العميل محتاج يعدّل أو يلغي طلب" }}>تواصل واتساب</WhatsAppLeadLink>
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
