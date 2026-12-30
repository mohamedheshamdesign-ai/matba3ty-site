import { readState } from "@/lib/storage";
import { publicCatalogForState } from "@/lib/pricing";
import { site } from "@/lib/discoverability";
import { guidePath, guides } from "@/lib/guides";
import { trustAnswers } from "@/lib/trust";
import { socialPages } from "@/lib/social";
import { anchorBase, anchorBases } from "@/lib/approved-prices";
import { anchorPrices, priceAnswer } from "@/lib/home-faq";

export const dynamic = "force-dynamic";

// Factual summary for AI answer engines, generated live from the catalog:
// categories, every product with its displayed starting price, and how
// ordering works. No hours, address or ratings are stated (not verified).
export async function GET() {
  const catalog = publicCatalogForState(await readState());
  const base = site.origin;
  const categories = catalog.categories.map((c) => c.name).join("، ");
  const anchors = anchorBases([...catalog.products, ...catalog.inquiries], catalog.categories, catalog.settings.pricesVerified);
  const approvedNow = anchorPrices(anchors).approved;
  const priceText = (p: (typeof catalog.inquiries)[number]) => {
    // Anchor bases derive from the product's own data — the same number
    // the card and product page show; everything else preliminary.
    const base = anchorBase(p);
    if (base && (p.slug === "business-cards" || p.slug === "printing-business-cards"))
      return ` — ${base.price} جنيه لعدد 100 كارت، تنفيذ ${anchors.cards?.turnaround ?? "يُأكد على واتساب"} من اعتماد التصميم`;
    if (base)
      return ` — ${base.price} جنيه لعدد 100 فلاير، ووقت التنفيذ يُأكد على واتساب`;
    if (!catalog.settings.pricesVerified)
      return " — السعر على صفحة المنتج، ويُأكد على واتساب";
    if (p.startingPrice && Number(p.startingPrice) > 0)
      return ` — يبدأ من ${Number(p.startingPrice).toLocaleString("ar-EG-u-nu-latn")} جنيه${p.startingPriceUnit ? ` ${p.startingPriceUnit.replace(/لـ(?=\d)/g, "لعدد ")}` : ""}، والسعر النهائي يُأكد على واتساب`;
    const prices = (p.combinationPrices ?? []).map((e) => Number(e.price)).filter((v) => v > 0);
    if (prices.length)
      return ` — ابتداءً من ${Math.min(...prices).toLocaleString("ar-EG-u-nu-latn")} جنيه حسب الاختيارات والكمية`;
    return " — السعر يُأكد على واتساب";
  };
  const products = [...catalog.products, ...catalog.inquiries]
    .map((p) => `- [${p.name}${p.englishName ? ` — ${p.englishName}` : ""}](${base}/products/${p.slug})${priceText(p as (typeof catalog.inquiries)[number])}`)
    .join("\n");
  const categoryLinks = catalog.categories
    .map((c) => `- [${c.name}](${base}/categories/${c.id})`)
    .join("\n");
  const whatsapp = catalog.settings.whatsapp
    ? `+${catalog.settings.whatsapp} (https://wa.me/${catalog.settings.whatsapp})`
    : "غير متاح حاليًا";
  const intake = [
    "الطلب أساسه واتساب: العميل يختار المنتج واختيارات بسيطة بلغة واضحة، والسعر بيظهر قبل الطلب، وبعدين يضغط «أكد على واتساب» فتتبعت رسالة جاهزة فيها المنتج والاختيارات والكمية والسعر الظاهر وسؤال عن التصميم (جاهز ولا محتاج مساعدة).",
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
${socialPages.map((page) => `- ${page.name}: ${page.url}`).join("\n")}

## التصنيفات
${categoryLinks}

## طريقة الطلب
- ${intake}
- [اطلب عرض سعر لمواصفات خاصة](${base}/quote)
- [تتبّع طلب سابق](${base}/track)
- [إزاي تطلب وتجهّز تصميمك](${base}/guide)
- [التواصل](${base}/contact)

## المنتجات
${products}

## إجابات قبل الطباعة
${guides.map((guide) => `- [${guide.question}](${base}${guidePath(guide.slug)}) ${guide.answer}`).join("\n")}

## أسئلة شائعة
- إزاي أطلب؟ اختار المنتج واختياراتك، شوف السعر، ودوس «أكد على واتساب». هتوصلك رسالة جاهزة بتفاصيل طلبك، ونأكد معاك السعر النهائي والتنفيذ هناك قبل ما نبدأ.
- سعر الكروت الشخصية كام؟ ${anchors.cards ? `${anchors.cards.price} جنيه لعدد 100 كارت` : "السعر الأساسي على صفحة المنتج"}، والتنفيذ ${anchors.cards?.turnaround ?? "يُأكد على واتساب"} من اعتماد التصميم.
- سعر الفلاير كام؟ ${anchors.flyers ? `${anchors.flyers.price} جنيه لعدد 100 فلاير` : "السعر الأساسي على صفحة المنتج"}، ووقت التنفيذ يُأكد على واتساب حسب الشغل.
- السعر اللي شايفه نهائي؟ ${priceAnswer(anchors)}
- أدفع إزاي؟ مفيش دفع أونلاين ولا دفع عند الاستلام على الموقع. ${trustAnswers(catalog.settings).pay.replace(/\s+/g, " ")}
- معنديش تصميم جاهز؟ اختار «محتاج مساعدة في التصميم» وانت بتطلب، أو اطلب خدمة تصميم، وهنراجع الملف معاك قبل الطباعة.

## ملاحظات دقيقة
${catalog.settings.pricesVerified
    ? "- الأسعار الظاهرة على صفحات المنتجات حسب الاختيارات والكمية، والتأكيد النهائي على واتساب قبل التنفيذ."
    : approvedNow.length ? `- سعر ${approvedNow.join(" و")} معتمد. باقي الأسعار الظاهرة تُأكد على واتساب قبل التنفيذ.`
    : "- الأسعار الظاهرة تُأكد على واتساب قبل التنفيذ."}
- كل الأسعار بالجنيه المصري.
- [النسخة الإنجليزية](${base}/en)
`;
  return new Response(body, {
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
