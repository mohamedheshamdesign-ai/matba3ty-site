import type { PublicCatalog } from "./pricing";

export type Listing = PublicCatalog["inquiries"][number];
export const uses: Record<string, string> = {
  "printing-business-cards": "علشان بيانات التواصل تفضل مع عملائك بعد المقابلة.",
  "printing-flyers": "لتوزيع العروض أو شرح خدماتك في ورقة واحدة.",
  "printing-stickers": "لتمييز عبواتك بعلامتك وبيانات المنتج.",
  "printing-letterheads": "لمراسلات الشركة والخطابات الرسمية.",
  "rubber-stamps": "لتكرار اسم النشاط أو بياناته على المستندات.",
  "printing-presentation-folders": "لتقديم عروض الأسعار ومستندات الشركة مع بعض.",
  "printing-prescriptions": "لوصفات العيادة وملاحظات المتابعة.",
  "educational-notes-printing": "لتجهيز مذكرات الطلبة وملفات التدريب.",
  "notebook-covers-printing": "لتمييز الكراسات والدفاتر بتصميمك.",
  "printing-banners": "لافتة تعرض رسالتك في الفعاليات أو أمام المحل.",
  "printing-flex": "لعرض اسم النشاط أو الإعلان على مساحة كبيرة.",
  "printing-vinyl": "لتغطية الأسطح برسومات أو إعلانات مخصصة.",
  "printing-seethrough": "للإعلانات على الواجهات الزجاجية.",
  "printing-canvas": "لعرض صورك وأعمالك الفنية على الحائط.",
  "certificates-printing": "لتكريم المشاركين في الدورات والمناسبات.",
  "logo-design": "لتصميم شعار يعرّف نشاطك.",
  "visual-identity": "لتوحيد شكل علامتك على المطبوعات والمنصات.",
  "facebook-design": "لتصميم محتوى صفحتك على فيسبوك.",
  "instagram-design": "لتجهيز محتوى بصري لحساب إنستجرام.",
  "bag-design": "لتخطيط شكل الكيس وتوزيع عناصر العلامة عليه.",
  "catalogue-design": "لترتيب صور منتجاتك وبياناتها في كتالوج.",
  "custom-boxes-design": "لتصميم شكل العبوة وتوزيع معلومات المنتج.",
  "print-design": "لتجهيز تصميم يناسب المطبوع المطلوب.",
};

export function printIndex(catalog: PublicCatalog) {
  return [...catalog.products.map(p => ({...p, instant: catalog.checkoutOpen})), ...catalog.inquiries.map(p => ({...p, instant:false}))];
}
function fold(text: string) {
  return text.toLowerCase().replace(/[أآإ]/g,"ا").replace(/ة/g,"ه").replace(/[ً-ْـ]/g,"").replaceAll("-"," ");
}
export function matches(item: Listing, query:string) {
  const text = fold([item.name,item.id,item.description,uses[item.id],item.categoryId,...item.otherCategories].join(" "));
  return fold(query).trim().split(/\s+/).every(word => text.includes(word));
}
