import type { PublicCatalog } from "./pricing";
import { defaultCategories, sectors } from "./categories";

export type Listing = PublicCatalog["inquiries"][number];
type SearchProduct = Listing | PublicCatalog['products'][number];
export const isQuotePath = (path: string) => /^\/quote(?:[?#]|$)/.test(path);
const aliases = new Map([
  ['business-cards','visiting cards بيزنس كارد'],['printing-business-cards','visiting cards بيزنس كارد'],
  ['thank-you','thank you cards'],['appointment','appointment cards'],['flyers','brochures leaflets'],
  ['printing-flyers','leaflets'],['printing-stickers','labels ستيكر ملصقات'],
]);
function pieceQuantities(item:SearchProduct) {
  // Pack counts are not piece quantities.
  return 'quantities' in item && !item.listed ? item.quantities : [];
}
export function minimumQuantity(item:SearchProduct) {
  const quantities=pieceQuantities(item);
  return quantities.length ? Math.min(...quantities) : undefined;
}
function searchTerms(query:string) {
  return query.replace(/[٠-٩۰-۹]/g,d=>String(d.charCodeAt(0)&15)).trim().split(/\s+/);
}
export function searchQuantity(query: string, item: SearchProduct) {
  const values = searchTerms(query).filter(term => /^\d+$/.test(term));
  if (values.length !== 1) return;
  const quantity = Number(values[0]);
  if (pieceQuantities(item).includes(quantity)) return quantity;
}
export function catalogFilter(query:string) {
  const terms=searchTerms(query);
  const quantities=terms.filter(t=>/^\d+$/.test(t)).map(Number);
  const words=terms.filter(t=>!/^\d+$/.test(t)).join(' ');
  return (item:SearchProduct)=>{
    if (!quantities.every(n=>pieceQuantities(item).includes(n))) return false;
    if (!words || matches(item,words)) return true;
    const alias=aliases.get(item.id);
    return !!alias && matches({...item,englishName:`${item.englishName??''} ${alias}`,categoryId:'',otherCategories:[]},words);
  };
}
export function description(item: Listing, catalog: PublicCatalog) {
  const repeated =
    item.description === catalog.settings.description ||
    (catalog.demo &&
      item.description ===
        "اختار التفاصيل اللي تناسب شغلك، وارفع تصميمك وإحنا نراجع الملف.");
  return (!repeated && item.description) || uses[item.id] || "";
}
export const purposes = [
  {
    name: "أعرّف الناس بشغلي",
    ids: [
      "business-cards",
      "printing-business-cards",
      "printing-presentation-folders",
      "printing-letterheads",
    ],
  },
  {
    name: "أعلن عن عرض",
    ids: ["flyers", "printing-flyers", "printing-banners", "printing-vinyl"],
  },
  {
    name: "أجهّز تغليف المنتج",
    ids: [
      "thank-you",
      "printing-stickers",
      "custom-boxes-design",
      "bag-design",
    ],
  },
  {
    name: "أنظّم شغل العيادة",
    ids: [
      "appointment",
      "printing-prescriptions",
      "rubber-stamps",
      "printing-letterheads",
    ],
  },
];
export const uses: Record<string, string> = {
  "business-cards": "سيب بيانات التواصل مع العميل بعد المقابلة.",
  flyers: "وزّع تفاصيل العرض في ورقة يقدر العميل يحتفظ بيها.",
  "thank-you": "ضيف رسالة شخصية جوه الشحنة.",
  appointment: "ذكّر زوارك بميعاد الزيارة الجاية.",
  "printing-business-cards":
    "علشان بيانات التواصل تفضل مع عملائك بعد المقابلة.",
  "printing-flyers": "لتوزيع العروض أو شرح خدماتك في ورقة واحدة.",
  "printing-stickers": "لتمييز عبواتك بعلامتك وبيانات المنتج.",
  "printing-letterheads": "لمراسلات الشركة والخطابات الرسمية.",
  "rubber-stamps": "لتكرار اسم النشاط أو بياناته على المستندات.",
  "printing-presentation-folders":
    "لتقديم عروض الأسعار ومستندات الشركة مع بعض.",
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
  return [
    ...catalog.products.map((p) => ({ ...p, instant: catalog.checkoutOpen })),
    ...catalog.inquiries.map((p) => ({ ...p, instant: false })),
  ];
}
function fold(text: string) {
  return text
    .toLowerCase()
    .replace(/[أآإ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/[ً-ْـ]/g, "")
    .replaceAll("-", " ");
}
export function matches(item: Listing, query: string) {
  const text = fold(
    [
      item.name,
      item.englishName,
      item.shortDescription,
      item.slug,
      item.id,
      item.description,
      uses[item.id],
      ...purposes.filter(purpose => purpose.ids.includes(item.id)).map(purpose => purpose.name),
      item.categoryId,
      defaultCategories.find((c) => c.id === item.categoryId)?.name ?? "",
      ...sectors.filter((sector) => sector.productIds.includes(item.id))
        .map((sector) => sector.name),
      ...item.otherCategories,
    ].join(" "),
  );
  return fold(query)
    .trim()
    .split(/\s+/)
    .every((word) => text.includes(word));
}
