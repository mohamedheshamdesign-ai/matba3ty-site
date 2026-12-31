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
/** Does this one product answer the query? Lists use `searchCatalog`, which
 * also corrects a typo and orders the results. */
export function catalogFilter(query:string) {
  return (item:SearchProduct)=>searchCatalog([item],query).length>0;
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
// written naturally and folded once below.
const SYNONYM_GROUPS: string[][] = [
  ["فلاير", "فلايرات", "فلير", "فلايرز", "منشور", "منشورات", "بروشور", "بروشورات", "flyer", "flyers", "leaflet", "leaflets", "brochure", "brochures"],
  ["مطوية", "مطويات", "بروشور", "بروشورات", "brochure", "brochures"],
  ["استيكر", "ستيكر", "استيكرات", "ستيكرات", "استكر", "ستكر", "ملصق", "ملصقات", "sticker", "stickers", "label", "labels"],
  ["ليبل", "ليبلات", "لابل", "label", "labels"],
  ["كروت", "كارت", "كرت", "كارد", "بطاقات", "بطاقة", "card", "cards"],
  ["بزنس", "بيزنس", "شخصي", "شخصية", "business", "visiting"],
  ["شنط", "شنطة", "أكياس", "كيس", "حقيبة", "حقائب", "bag", "bags"],
  ["كوباية", "كوبايات", "كوب", "أكواب", "مج", "مجات", "mug", "mugs", "cup", "cups"],
  ["منيو", "منيوهات", "مينيو", "قائمة", "menu", "menus"],
  ["رولاب", "رول أب", "rollup", "roll up"],
  ["بانر", "بنر", "بانرات", "لافتة", "لافتات", "يافطة", "يفط", "يفطة", "banner", "banners", "sign", "signs"],
  ["علب", "علبة", "بوكس", "بوكسات", "كرتونة", "كراتين", "box", "boxes"],
  ["تغليف", "packaging", "package"],
  ["نوت بوك", "نوتبوك", "نوت", "دفتر", "دفاتر", "كراسة", "كشكول", "كشاكيل", "notebook", "notebooks"],
  ["أجندة", "أجندات", "اچندة", "agenda", "agendas"],
  ["روشتات", "روشتة", "روشيتة", "prescription", "prescriptions"],
  ["ليترهيد", "لترهيد", "letterhead", "letterheads"],
  ["ختم", "أختام", "أكلاشيه", "أكلاشيهات", "stamp", "stamps"],
  ["دعوات", "دعوة", "invitation", "invitations"],
  ["فرح", "أفراح", "زفاف", "خطوبة", "wedding"],
  ["شهادات", "شهادة", "certificate", "certificates"],
  ["أظرف", "ظرف", "ظروف", "envelope", "envelopes"],
  ["فواتير", "فاتورة", "invoice", "invoices"],
  ["بادج", "بادجات", "باج", "باجات", "كارنيه", "كارنيهات", "badge", "badges", "id cards"],
  ["لانيارد", "lanyard", "lanyards"],
  ["تيشيرت", "تيشرت", "تيشيرتات", "تيشرتات", "tshirt", "tshirts", "t shirt", "t shirts"],
  ["يونيفورم", "uniform", "uniforms"],
  ["كانفس", "كانفاس", "canvas"],
  ["بوستر", "بوسترات", "poster", "posters"],
  ["كتالوج", "كتالوجات", "كتيب", "كتيبات", "catalog", "catalogue", "catalogues", "booklet", "booklets"],
  ["تقويم", "نتيجة", "نتايج", "كلندر", "كالندر", "calendar", "calendars"],
  ["فولدر", "فولدرات", "ملف", "folder", "folders"],
  ["لوجو", "شعار", "logo"],
  ["تصميم", "design"],
  ["هدايا", "هدية", "gift", "gifts"],
  ["مذكرات", "مذكرة", "ملزمة", "ملازم"],
  ["أغلفة", "غلاف", "cover", "covers"],
  ["فليكس", "فيليكس", "فلكس", "flex"],
  ["فينيل", "vinyl"],
  ["سي ثرو", "see through", "seethrough"],
  ["تيكيت", "تيكت", "تذاكر", "تذكرة", "ticket", "tickets"],
  ["كوبون", "كوبونات", "coupon", "coupons"],
  ["قلم", "أقلام", "pen", "pens"],
  ["درع", "دروع", "shield", "shields"],
  ["ميدالية", "ميداليات", "keychain", "keychains"],
  ["كاب", "كابات", "cap", "caps"],
];
const synonyms = new Map<string, Set<string>>();
for (const group of SYNONYM_GROUPS) {
  const folded = group.map(fold);
  for (const word of folded)
    synonyms.set(word, new Set([...(synonyms.get(word) ?? []), ...folded]));
}
// One way only: every roll-up is a stand, but a roll-up search wants roll-ups,
// and a book with glue binding is not a sticker.
for (const [word, extra] of [
  ["ستاند", ["رول أب", "إكس بانر", "بوب أب", "stand", "stands"]],
  ["stand", ["ستاند"]],
  ["لاصق", ["استيكر", "ستيكر", "ملصق", "ملصقات", "sticker", "stickers"]],
] as const)
  synonyms.set(fold(word), new Set([fold(word), ...extra.map(fold)]));

// Written with a space by some and joined by others; one form is searched.
const PHRASES: [RegExp, string][] = [
  [/(^|\s)تي شي?رت(ات)?(?=\s|$)/g, "$1تيشيرت"],
  [/(^|\s)(رول اب|roll up|رولات)(?=\s|$)/g, "$1رولاب"],
  [/(^|\s)نوت بوك(?=\s|$)/g, "$1نوتبوك"],
  [/(^|\s)t shirts?(?=\s|$)/g, "$1tshirt"],
];
// Words for what goes in the box or for the season, never for a product: the
// products that serve them, in the order a first customer needs them.
const NEEDS: { words: RegExp; ids: string[] }[] = [
  {
    words: needWords("كحك", "كعك", "كيك", "كيكة", "كيكات", "كب كيك", "تورتة", "تورته", "تورت", "بسكوت", "بسكويت", "حلويات", "حلوى", "cake", "cakes", "cookies", "sweets"),
    ids: ["food-boxes", "printing-boxes", "pillow-gift-boxes", "sealing-stickers", "printing-stickers", "thank-you", "thank-you-cards"],
  },
  {
    // «عيد ميلاد» is a birthday, and has invitations of its own.
    words: needWords("رمضان", "رمضانية", "رمضاني", "عيد(?! ميلاد)", "العيد(?! ميلاد)", "اعياد(?! ميلاد)", "عيدية", "ramadan", "eid"),
    ids: ["greeting-cards", "sealing-stickers", "printing-stickers", "printing-boxes", "pillow-gift-boxes", "printing-paper-bags", "takeaway-bags", "gift-tags"],
  },
];
function needWords(...words: string[]) {
  return new RegExp(`(^| )و?(?:بال|لل|ال|ب|ل)?(?:${words.map((word) => word.includes("(?!") ? word : foldSearchText(word)).join("|")})(?= |$)`, "g");
}
/** A search for a box wants boxes, before what is designed for or stuck on one. */
const BOX_WORDS = new Set(["علب", "علبة", "بوكس", "بوكسات", "كرتونة", "كراتين", "box", "boxes"].map(foldSearchText));

// Words that say "I want to print" and not what to print.
const FILLER = new Set(
  ["طباعة", "طبع", "اطبع", "نطبع", "مطبوع", "مطبوعة", "عايز", "عايزة", "عاوز", "محتاج", "عمل", "اعمل",
    "سعر", "أسعار", "بكام", "كام", "في", "من", "على", "مع", "أو", "و", "عن", "لعمل",
    "print", "printing", "printed", "price", "for", "and", "the"].map(fold),
);

/** «و», «ب», «ل» and «ال» are written joined to the word in Arabic. */
const PARTICLE = "(?:و?(?:بال|لل|ال|ب|ل)?)";
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const wholeWord = (word: string) => new RegExp(`(^| )${PARTICLE}${escape(word)}(?= |$)`);
const wordStart = (word: string) => new RegExp(`(^| )${PARTICLE}${escape(word)}`);
const plain = (text: string) => ` ${fold(text).replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;

type SearchEntry<T> = { item: T; name: string; names: string; text: string };
function searchEntry<T extends SearchProduct>(item: T): SearchEntry<T> {
  const name = plain(item.name);
  const names = `${name}${plain([item.englishName, aliases.get(item.id), item.id].join(" "))}`;
  return {
    item, name, names,
    text: `${names}${plain([
      item.shortDescription, item.slug, item.description, uses[item.id],
      ...purposes.filter((purpose) => purpose.ids.includes(item.id)).map((purpose) => purpose.name),
      ...defaultCategories.filter((c) => c.id === item.categoryId || item.otherCategories.includes(c.id)).map((c) => c.name),
      ...sectors.filter((sector) => sector.productIds.includes(item.id)).map((sector) => sector.name),
    ].join(" "))}`,
  };
}

type WordTest = { name: (entry: SearchEntry<unknown>) => boolean; any: (entry: SearchEntry<unknown>) => boolean };
/** What was typed may be the start of a word, so results appear while typing.
 * A synonym has to be the whole word: «كوب» is not «كوبون». */
function wordTest(typed: string, meanings: Iterable<string>): WordTest {
  const others = [...meanings].map(wholeWord);
  const start = typed.length < 4 && others.length ? wholeWord(typed) : wordStart(typed);
  const name = (entry: SearchEntry<unknown>) =>
    start.test(entry.names) || others.some((test) => test.test(entry.names));
  // Two or three letters start too many unrelated words inside a description.
  const inText = typed.length > 3 ? start : wholeWord(typed);
  return { name, any: (entry) => name(entry) || inText.test(entry.text) || others.some((test) => test.test(entry.text)) };
}

/** One letter added, missing, changed, or two neighbours swapped. */
export function oneTypoApart(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return a === b;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length > b.length) return a.slice(i + 1) === b.slice(i);
  if (b.length > a.length) return a.slice(i) === b.slice(i + 1);
  return a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}

/** The products that answer a query, best first. */
export function searchCatalog<T extends SearchProduct>(items: readonly T[], query: string): T[] {
  const terms = searchTerms(query);
  const quantities = terms.filter((term) => /^\d+$/.test(term)).map(Number);
  const entries = items
    .filter((item) => quantities.every((quantity) => pieceQuantities(item).includes(quantity)))
    .map(searchEntry);
  const written = plain(terms.filter((term) => !/^\d+$/.test(term)).join(" ")).trim();
  const phrase = PHRASES.reduce(
    (text, [pattern, replacement]) => text.replace(pattern, replacement), written);
  const typed = phrase.split(" ").filter(Boolean);
  const meaningful = typed.filter((word) => !FILLER.has(word));
  const words = meaningful.length ? meaningful : typed;
  if (!words.length) return entries.map((entry) => entry.item);

  const need = NEEDS.find((item) => phrase.search(item.words) >= 0);
  if (need) {
    const named = (entry: SearchEntry<T>) => entry.name.search(need.words) >= 0;
    const place = (entry: SearchEntry<T>) => named(entry) ? -1 : need.ids.indexOf(entry.item.id);
    const listed = entries.filter((entry) => named(entry) || need.ids.includes(entry.item.id)).sort((a, b) => place(a) - place(b));
    // The rest of what was typed: «استيكر كحك» wants the stickers first.
    const rest = phrase.replace(need.words, " ").split(" ").filter((word) => word && !FILLER.has(word));
    const tests = rest.map((word) => wordTest(word, synonyms.get(word) ?? []));
    const asked = (entry: SearchEntry<T>) => tests.length > 0 && tests.every((test) => test.name(entry));
    const others = listed.some(asked) ? [] : entries.filter((entry) => asked(entry) && !listed.includes(entry));
    if (listed.length) return [...listed.filter(asked), ...others, ...listed.filter((entry) => !asked(entry))].map((entry) => entry.item);
  }

  let vocabulary: Set<string> | undefined;
  const known = () => {
    vocabulary ??= new Set([...synonyms.keys(), ...entries.flatMap((entry) => entry.names.split(" "))]);
    return vocabulary;
  };
  const tests: WordTest[] = [];
  for (const raw of words) {
    const bare = raw.replace(/^و?(?:بال|لل|ال)(?=.{3})/, "");
    const word = bare !== raw && known().has(bare) && !known().has(raw) ? bare : raw;
    let test = wordTest(word, synonyms.get(word) ?? []);
    if (!entries.some(test.any)) {
      // Only a longer word nobody knows is corrected, so real words never drift.
      const close = word.length < 5 ? []
        : [...known()].filter((candidate) => candidate.length > 3 && oneTypoApart(word, candidate));
      if (!close.length) continue;
      test = wordTest(close[0], new Set(close.flatMap((candidate) => [candidate, ...(synonyms.get(candidate) ?? [])])));
      if (!entries.some(test.any)) continue;
    }
    tests.push(test);
  }
  if (!tests.length) return [];

  let found = entries.filter((entry) => tests.every((test) => test.any(entry)));
  if (!found.length) {
    // «شهادة تقدير»: nothing says both, so offer what is named after most of it.
    const score = (entry: SearchEntry<T>) => tests.filter((test) => test.name(entry)).length;
    const best = Math.max(...entries.map(score));
    found = best ? entries.filter((entry) => score(entry) === best) : [];
  }
  // Names that open with the phrase («علب» finds boxes before box design),
  // then the phrase in the name, the words in the name, the meaning in the
  // name, then the rest. Stable within each band.
  const wantsBox = BOX_WORDS.has(words[0]);
  const isBox = (name: string) => BOX_WORDS.has(name.trim().split(" ")[0]);
  const rank = ({ name, names, ...entry }: SearchEntry<T>) => {
    if (wantsBox && isBox(name) && tests.every((test) => test.name({ name, names, ...entry }))) return 0;
    if (name.startsWith(` ${written}`)) return 0;
    if (name.includes(written)) return 1;
    if (words.every((word) => name.includes(word))) return 2;
    return tests.every((test) => test.name({ name, names, ...entry })) ? 3 : 4;
  };
  return found
    .map((entry, index) => ({ item: entry.item, index, rank: rank(entry) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((entry) => entry.item);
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
    let quantity: number | undefined, unit = "قطعة";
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
      else if (value && / دفتر$/.test(value.label)) unit = "دفتر";
    }
    const parts = [
      // Plain "100 قطعة": a tatweel before the digits ("لـ100") renders as
      // a stray Latin-looking glyph in RTL text (a11y finding 8).
      ...(quantity ? [`${quantity} ${unit}`] : []),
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
  const quantity = basis.match(/\d+ (?:قطعة|دفتر)/);
  if (quantity) return quantity[0];
  return basis.replace(/^لأصغر اختيار: /, "");
}
