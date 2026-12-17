import { readState } from "@/lib/storage";
import { publicCatalogForState } from "@/lib/pricing";
import { site } from "@/lib/discoverability";

export const dynamic = "force-dynamic";

// Factual summary for AI answer engines. No prices, hours, address or
// ratings are stated here because the shop has not verified them yet.
export async function GET() {
  const catalog = publicCatalogForState(await readState());
  const base = site.origin;
  const categories = catalog.categories.map((c) => c.name).join("، ");
  const products = [...catalog.products, ...catalog.inquiries]
    .map((p) => `- ${p.name}: ${base}/products/${p.slug}`)
    .join("\n");
  const whatsapp = catalog.settings.whatsapp
    ? `+${catalog.settings.whatsapp} (https://wa.me/${catalog.settings.whatsapp})`
    : "غير متاح حاليًا";
  const intake = catalog.requestsOpen
    ? "استقبال الطلبات مفتوح: العميل يختار المنتج والمواصفات، يؤكد الطلب، ثم يرسله إلى واتساب المطبعة برسالة جاهزة فيها تفاصيل الطلب والسعر، ويستمر التواصل مع خدمة العملاء على واتساب. لا يوجد دفع إلكتروني أو دفع عند الاستلام على الموقع."
    : "استقبال الطلبات متوقف مؤقتًا حاليًا؛ يمكن تصفح المنتجات فقط. عند فتح الاستقبال، يتم تأكيد الطلب وإرساله إلى واتساب المطبعة برسالة جاهزة فيها تفاصيل الطلب والسعر، ويستمر التواصل مع خدمة العملاء على واتساب. لا يوجد دفع إلكتروني أو دفع عند الاستلام على الموقع.";
  const body = `# مطبعتي Matba3ty

> مطبعة أونلاين في مصر لطباعة مطبوعات الأعمال: كروت شخصية، فلايرات وبروشور، استيكرز وملصقات، فولدرات، تغليف وعلب، بانرات ولافتات، وخدمات تصميم مطبوعات. اطبع كل حاجة من مكان واحد.

## عن المطبعة
- الاسم: مطبعتي (Matba3ty)
- الموقع: ${base}
- واتساب خدمة العملاء: ${whatsapp}
- التصنيفات: ${categories}

## طريقة الطلب
${intake}
- لطلب تسعير مواصفات خاصة: ${base}/quote
- لتتبع طلب سابق: ${base}/track
- دليل اختيار الورق وتجهيز ملفات الطباعة: ${base}/guide
- التواصل: ${base}/contact

## المنتجات
${products}

## ملاحظات دقيقة
- الأسعار والمواصفات النهائية تؤكدها المطبعة مع العميل قبل التنفيذ؛ لا تعتمد أي سعر غير ظاهر على صفحة المنتج.
- النسخة الإنجليزية: ${base}/en
`;
  return new Response(body, {
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
