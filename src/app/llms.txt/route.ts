import { readState } from "@/lib/storage";
import { publicCatalogForState } from "@/lib/pricing";
import { site } from "@/lib/discoverability";

export const dynamic = "force-dynamic";

// Factual summary for AI answer engines, generated live from the catalog:
// categories, every product with its displayed starting price, and how
// ordering works. No hours, address or ratings are stated (not verified).
export async function GET() {
  const catalog = publicCatalogForState(await readState());
  const base = site.origin;
  const categories = catalog.categories.map((c) => c.name).join("، ");
  const priceText = (p: (typeof catalog.inquiries)[number]) => {
    // BIZ-01: no exact prices here until the owner verifies them.
    if (!catalog.settings.pricesVerified)
      return " — سعر مبدئي على صفحة المنتج يُأكد على واتساب";
    if (p.startingPrice && Number(p.startingPrice) > 0)
      return ` — يبدأ من ${Number(p.startingPrice).toLocaleString("ar-EG-u-nu-latn")} جنيه${p.startingPriceUnit ? ` ${p.startingPriceUnit.replace(/لـ(?=\d)/g, "لعدد ")}` : ""}، والسعر النهائي يُأكد على واتساب`;
    const prices = (p.combinationPrices ?? []).map((e) => Number(e.price)).filter((v) => v > 0);
    if (prices.length)
      return ` — ابتداءً من ${Math.min(...prices).toLocaleString("ar-EG-u-nu-latn")} جنيه حسب الاختيارات والكمية`;
    return " — السعر يُأكد على واتساب";
  };
  const products = [...catalog.products, ...catalog.inquiries]
    .map((p) => `- ${p.name}${p.englishName ? ` (${p.englishName})` : ""}: ${base}/products/${p.slug}${priceText(p as (typeof catalog.inquiries)[number])}`)
    .join("\n");
  const categoryLinks = catalog.categories
    .map((c) => `- ${c.name}: ${base}/categories/${c.id}`)
    .join("\n");
  const whatsapp = catalog.settings.whatsapp
    ? `+${catalog.settings.whatsapp} (https://wa.me/${catalog.settings.whatsapp})`
    : "غير متاح حاليًا";
  const intake = [
    "الطلب أساسه واتساب: العميل يختار المنتج واختيارات بسيطة بلغة واضحة، والسعر بيظهر قبل الطلب، وبعدين يضغط «اطلب على واتساب» فتتبعت رسالة جاهزة فيها المنتج والاختيارات والكمية والسعر الظاهر وسؤال عن التصميم (جاهز ولا محتاج مساعدة).",
    "التأكيد النهائي للسعر والتنفيذ بيتم على واتساب قبل ما التنفيذ يبدأ. مفيش دفع إلكتروني ولا دفع عند الاستلام على الموقع.",
    catalog.requestsOpen
      ? "المواصفات الخاصة أو المختلفة عن الاختيارات المعروضة ممكن تتبعت كنموذج طلب عرض سعر أو على واتساب مباشرة، والسعر يُأكد على واتساب قبل التنفيذ."
      : "المواصفات الخاصة أو المختلفة عن الاختيارات المعروضة تتبعت على واتساب، والسعر يُأكد هناك قبل التنفيذ.",
  ].join("\n- ");
  const body = `# مطبعتي Matba3ty

> مطبعة أونلاين في مصر لطباعة مطبوعات الأعمال: كروت شخصية، فلايرات وبروشور، استيكرز وملصقات، فولدرات، تغليف وعلب، بانرات ولافتات، وخدمات تصميم مطبوعات. اطبع كل حاجة من مكان واحد.

## عن المطبعة
- الاسم: مطبعتي (Matba3ty)
- الموقع: ${base}
- واتساب خدمة العملاء: ${whatsapp}
- التصنيفات: ${categories}

## التصنيفات
${categoryLinks}

## طريقة الطلب
- ${intake}
- لطلب تسعير مواصفات خاصة: ${base}/quote
- لتتبع طلب سابق: ${base}/track
- دليل اختيار الورق وتجهيز ملفات الطباعة: ${base}/guide
- التواصل: ${base}/contact

## المنتجات
${products}

## ملاحظات دقيقة
${catalog.settings.pricesVerified
    ? "- الأسعار الظاهرة على صفحات المنتجات حسب الاختيارات والكمية، والتأكيد النهائي على واتساب قبل التنفيذ."
    : "- الأسعار الظاهرة على صفحات المنتجات أسعار مبدئية لاختياراتك وتُأكد على واتساب قبل التنفيذ؛ المواصفات الخاصة أو المختلفة عن الاختيارات سعرها يُأكد على واتساب أيضًا."}
- كل الأسعار بالجنيه المصري، ومن غير ضريبة مضافة إلا لو اتفق على غير كده.
- النسخة الإنجليزية: ${base}/en
`;
  return new Response(body, {
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
