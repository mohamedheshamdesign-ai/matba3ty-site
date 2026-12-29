import type { PublicCatalog } from "./pricing";
import { defaultCategories, sectors } from "./categories";

export type Listing = PublicCatalog["inquiries"][number];
type SearchProduct = Listing | PublicCatalog['products'][number];
export const isQuotePath = (path: string) => /^\/quote(?:[?#]|$)/.test(path);
const aliases = new Map([
  ['business-cards','visiting cards بيزنس كارد'],['printing-business-cards','visiting cards بيزنس كارد'],
  ['thank-you','thank you cards'],['appointment','appointment cards'],['flyers','brochures leaflets'],
  ['printing-flyers','leaflets'],['printing-stickers','labels ستيكر ملصقات'],
  ['printing-menus','menu قائمة طعام'],['printing-paper-bags','شنط أكياس bags'],
  ['printing-boxes','علب بوكس boxes packaging'],['printing-roll-up','رولاب rollup ستاند'],
  ['printed-mugs','مج كوب mugs'],['printing-brochures','فلاير brochures'],
  ['rubber-stamps','ختم أختام stamp'],['printing-letterheads','ورق رسمي letterhead'],
  ['tote-bags','شنطة قماش tote'],['printing-prescriptions','روشتة prescriptions'],
]);
function pieceQuantities(item:SearchProduct) {
  // What the customer can pick wins over the technical list behind it.
  const fromChoices = (item.customerChoices ?? [])
    .flatMap((group) => group.values.map((value) => value.quantity))
    .filter((quantity): quantity is number => !!quantity && quantity > 0);
  if (fromChoices.length) return [...new Set(fromChoices)].sort((a, b) => a - b);
  // Pack counts are not piece quantities.
  return 'quantities' in item && item.quantities?.length && !item.listed ? item.quantities : [];
}
/** Every piece quantity a customer can pick, for listing filters/sort. */
export function quantityOptions(item: SearchProduct): number[] {
  return pieceQuantities(item);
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
/** Arabic-insensitive folding for search: hamza/alef forms, ة/ه, ى/ي,
 * ؤ/و, ئ/ي, diacritics, tatweel and Arabic-Indic digits all collapse so
 * «استيكر»/«ستيكر»-style spelling variants and «٢٥٠» find the same items. */
export function foldSearchText(text: string) {
  return text
    .toLowerCase()
    .replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) & 15))
    .replace(/[أآإٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/[ً-ْٰـ]/g, "")
    .replaceAll("-", " ");
}
const fold = foldSearchText;

// Customer vocabulary -> catalog vocabulary (I-4). Keys and values are
// written naturally and folded once below; a query word matches when the
// word itself or any of its synonyms appears in the item text.
const SYNONYM_GROUPS: string[][] = [
  ["فلاير", "فلايرات", "بروشور", "بروشورات", "منشور", "منشورات", "flyer", "flyers", "brochure", "brochures", "leaflet", "leaflets"],
  ["استيكر", "ستيكر", "استيكرات", "ستيكرات", "استكر", "ملصق", "ملصقات", "لاصق", "sticker", "stickers", "label", "labels"],
  ["كروت", "كارت", "بطاقات", "بطاقة", "card", "cards"],
  ["شنط", "شنطة", "أكياس", "كيس", "حقيبة", "حقائب", "bag", "bags"],
  ["مج", "مجات", "كوب", "أكواب", "mug", "mugs", "cup"],
  ["منيو", "قائمة", "menu", "menus"],
  ["رولاب", "رول", "رول أب", "rollup", "roll up", "ستاند"],
  ["بانر", "بنر", "لافتة", "لافتات", "يافطة", "يفط", "banner", "banners", "sign"],
  ["علب", "علبة", "بوكس", "box", "boxes"],
  ["تغليف", "packaging", "package"],
  ["نوت بوك", "نوت", "دفتر", "دفاتر", "كراسة", "notebook", "notebooks"],
  ["روشتات", "روشتة", "prescription", "prescriptions"],
  ["ليترهيد", "letterhead", "letterheads"],
  ["ختم", "أختام", "stamp", "stamps"],
  ["دعوات", "دعوة", "invitation", "invitations"],
  ["شهادات", "شهادة", "certificate", "certificates"],
  ["أظرف", "ظرف", "envelope", "envelopes"],
  ["فواتير", "فاتورة", "invoice", "invoices"],
  ["كارنيه", "كارنيهات"],
  ["لانيارد", "lanyard", "lanyards"],
  ["يونيفورم", "تيشيرت", "تيشرت", "uniform", "uniforms"],
  ["كانفس", "كانفاس", "canvas"],
  ["بوستر", "بوسترات", "poster", "posters"],
  ["كتالوج", "كتيب", "catalog", "catalogue", "booklet"],
  ["تقويم", "نتيجة", "calendar", "calendars"],
  ["فولدر", "فولدرات", "ملف", "folder", "folders"],
  ["لوجو", "شعار", "logo"],
  ["تصميم", "design"],
  ["هدايا", "هدية", "gift", "gifts"],
  ["مذكرات", "مذكرة"],
  ["أغلفة", "غلاف", "cover", "covers"],
  ["فليكس", "فيليكس", "flex"],
  ["فينيل", "vinyl"],
  ["سي ثرو", "see through", "seethrough"],
  ["تيكيت", "تذاكر", "تذكرة", "ticket", "tickets"],
  ["كوبون", "كوبونات", "coupon", "coupons"],
];
const synonyms = new Map<string, string[]>();
for (const group of SYNONYM_GROUPS) {
  const folded = [...new Set(group.map(fold))];
  for (const word of folded)
    synonyms.set(word, [...new Set([...(synonyms.get(word) ?? []), ...folded])]);
}
function wordVariants(word: string): string[] {
  return synonyms.get(word) ?? [word];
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
    .filter(Boolean)
    .every((word) => wordVariants(word).some((variant) => text.includes(variant)));
}

// Two customer sale-mode labels only (UX-04): internal instant/detailed/
// quote states never leak into customer copy or the pricing filter.
export const saleModeLabel = (item: { saleMode?: string }) =>
  item.saleMode === "quote" ? "اطلب عرض سعر" : "سعر حسب المواصفات";

export function matchesSaleMode(item: { saleMode?: string }, mode: string) {
  if (mode === "all") return true;
  if (mode === "detailed") return item.saleMode !== "quote";
  if (mode === "quote") return item.saleMode === "quote";
  return true;
}

type PriceItem = {
  saleMode?: string;
  startingPrice?: string;
  startingPriceUnit?: string;
  combinationPrices?: { selections?: { groupId: string; valueId: string }[]; price: string }[];
  packs?: { id: string; name: string; price?: string }[];
  customerChoices?: { id?: string; groupId?: string; name: string; values: { id: string; label: string; quantity?: number }[] }[];
};

/** Starting price with its basis (CMP-07/OPS-05/VIS-02): every from-price
 * states the quantity/unit or smallest selection it belongs to. */
export type StartingPriceInfo = {
  price: number;
  basis: string;
  /** Quantity the from-price belongs to, when known. */
  quantity?: number;
  /** Per-piece price at that quantity, when known. */
  perPiece?: number;
  /** Cheapest combination selections: the product page opens on these so
   * the opening price matches the card «ابتداءً من» price. */
  selections?: { groupId: string; valueId: string }[];
};
export function startingPriceInfo(item: PriceItem): StartingPriceInfo | null {
  const combos = (item.combinationPrices ?? [])
    .map((entry) => ({ ...entry, value: Number(entry.price) }))
    .filter((entry) => Number.isFinite(entry.value) && entry.value > 0)
    .sort((a, b) => a.value - b.value);
  const comboQuantity = () => {
    const cheapest = combos[0];
    let quantity: number | undefined;
    for (const sel of cheapest?.selections ?? []) {
      const group = (item.customerChoices ?? []).find(
        (g) => (g.groupId ?? g.id) === sel.groupId,
      );
      const value = group?.values.find((v) => v.id === sel.valueId);
      if (value?.quantity) quantity = value.quantity;
      else if (sel.groupId === "quantity") {
        const parsed = Number(sel.valueId.replace(/\D/g, ""));
        if (parsed > 0) quantity = parsed;
      }
    }
    return quantity;
  };
  const comboBasis = () => {
    const cheapest = combos[0];
    if (!cheapest?.selections?.length) return "لأصغر اختيار متاح";
    const labels: string[] = [];
    let quantity: number | undefined;
    for (const sel of cheapest.selections) {
      const group = (item.customerChoices ?? []).find(
        (g) => (g.groupId ?? g.id) === sel.groupId,
      );
      const value = group?.values.find((v) => v.id === sel.valueId);
      if (value?.quantity) quantity = value.quantity;
      else if (sel.groupId === "quantity") {
        const parsed = Number(sel.valueId.replace(/\D/g, ""));
        if (parsed > 0) quantity = parsed;
      }
      if (value && !value.quantity) labels.push(value.label);
    }
    const parts = [
      // Plain "100 قطعة": a tatweel before the digits ("لـ100") renders as
      // a stray Latin-looking glyph in RTL text (a11y finding 8).
      ...(quantity ? [`${quantity} قطعة`] : []),
      ...labels,
    ];
    return parts.length ? `لأصغر اختيار: ${parts.join(" · ")}` : "لأصغر اختيار متاح";
  };
  const declared = Number(item.startingPrice);
  // A typed "starts from" number only speaks for quote products. Where the
  // price table exists, the cheapest real choice is the honest number.
  if (Number.isFinite(declared) && declared > 0 && (item.saleMode === "quote" || !combos.length)) {
    const quantity = comboQuantity() ??
      (Number(item.startingPriceUnit?.match(/(\d+)\s*قطعة/)?.[1]) || undefined);
    return {
      price: declared,
      ...(quantity ? { quantity, perPiece: declared / quantity } : {}),
      ...(combos.length && combos[0].value === declared && combos[0].selections?.length
        ? { selections: combos[0].selections } : {}),
      // Normalise owner-entered units the same way ("لـ100 قطعة" stored
      // in the dashboard must not reach the customer with the tatweel).
      // «للعلبة عند كميات» reads unfinished: the unit price follows the count.
      basis: item.startingPriceUnit?.trim().replace(/لـ(?=\d)/g, "لعدد ").replace(/ عند كميات$/, "، حسب الكمية") ||
        (item.saleMode === "quote" ? "للوحدة" : comboBasis()),
    };
  }
  if (item.saleMode === "quote") return null;
  const packs = (item.packs ?? [])
    .map((pack) => ({ ...pack, value: Number(pack.price) }))
    .filter((pack) => Number.isFinite(pack.value) && pack.value > 0)
    .sort((a, b) => a.value - b.value);
  if (combos.length && (!packs.length || combos[0].value <= packs[0].value)) {
    const quantity = comboQuantity();
    return {
      price: combos[0].value,
      basis: comboBasis(),
      ...(quantity ? { quantity, perPiece: combos[0].value / quantity } : {}),
      ...(combos[0].selections?.length ? { selections: combos[0].selections } : {}),
    };
  }
  if (packs.length) return { price: packs[0].value, basis: `للباقة: ${packs[0].name}` };
  return null;
}

/** "100 قطعة" out of a longer price basis. */
export function shortBasis(basis?: string): string {
  if (!basis) return "";
  const quantity = basis.match(/(\d+) قطعة/);
  if (quantity) return `${quantity[1]} قطعة`;
  return basis.replace(/^لأصغر اختيار: /, "");
}
