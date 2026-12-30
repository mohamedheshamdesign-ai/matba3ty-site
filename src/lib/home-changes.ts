import type { HomeContent } from "./home-content";

/** What the shop's visitors will see change, in the owner's words. */
export interface HomeChange { what: string; before: string; after: string }
export interface HomeNames {
  products: ReadonlyMap<string, string>;
  categories: ReadonlyMap<string, string>;
  sectors: ReadonlyMap<string, string>;
  stage: ReadonlyMap<string, string>;
  pages: ReadonlyMap<string, string>;
  sections: Record<HomeContent["order"][number], string>;
}

const texts: [keyof HomeContent, string][] = [
  ["headline", "العنوان الكبير"], ["description", "الكلام تحت العنوان"], ["button", "الزر الرئيسي"], ["secondary", "الزر التاني"],
  ["featuredTitle", "عنوان المنتجات"], ["categoryTitle", "عنوان التصنيفات"], ["sectorsTitle", "عنوان «بتطبع لمين»"],
  ["promoTitle", "عنوان العرض"], ["promoText", "نص العرض"], ["stepsTitle", "عنوان الخطوات"], ["faqTitle", "عنوان الأسئلة"],
  ["footer", "الكلام في آخر الصفحة"], ["whatsapp", "رقم واتساب"], ["email", "البريد"], ["address", "العنوان"], ["social", "رابط صفحة التواصل"],
  ["englishHeading", "عنوان الصفحة الإنجليزية"],
];

export function homeChanges(before: HomeContent, after: HomeContent, names: HomeNames): HomeChange[] {
  const changes: HomeChange[] = [];
  const add = (what: string, was: string, now: string) => {
    if (was.trim() !== now.trim()) changes.push({ what, before: was.trim() || "فاضي", after: now.trim() || "فاضي" });
  };
  const list = (ids: readonly string[] | undefined, of: ReadonlyMap<string, string>, none: string) =>
    ids?.length ? ids.map((id) => of.get(id) ?? id).join("، ") : none;
  const page = (path: string) => (path ? names.pages.get(path) ?? path : "من غير رابط");
  const picture = (id: string) => (id ? "صورة مرفوعة" : "من غير صورة");

  for (const [key, what] of texts) add(what, String(before[key] ?? ""), String(after[key] ?? ""));
  add("الشريط اللي فوق", before.announce ? before.announcement : "مخفي", after.announce ? after.announcement : "مخفي");
  if (after.announce) add("الشريط بالإنجليزي", before.announcementEn, after.announcementEn);
  add("الزر الرئيسي بيفتح", page(before.link), page(after.link));
  add("الزر التاني بيفتح", page(before.secondaryLink), page(after.secondaryLink));
  add("الشريط بيفتح", page(before.announcementLink), page(after.announcementLink));
  add("العرض بيفتح", page(before.promoLink), page(after.promoLink));
  for (const [key, what] of [["heroImage", "صورة الواجهة"], ["promoImage", "صورة العرض"]] as const)
    if (before[key] !== after[key]) changes.push({ what, before: picture(before[key]), after: after[key] ? "صورة جديدة" : "من غير صورة" });
  // Only the cards that show, so a longer list behind the limit is no change.
  add("المنتجات الظاهرة", list(before.featured.slice(0, before.count), names.products, "اختيار الموقع"), list(after.featured.slice(0, after.count), names.products, "اختيار الموقع"));
  add("التصنيفات", list(before.categories, names.categories, "كل التصنيفات"), list(after.categories, names.categories, "كل التصنيفات"));
  add("المجسمات في الواجهة", list(before.stage, names.stage, "من غير"), list(after.stage, names.stage, "من غير"));
  add("«بتطبع لمين»", list(before.sectors, names.sectors, "مخفي"), list(after.sectors, names.sectors, "مخفي"));
  add("خطوات الطلب", before.steps.join(" ← "), after.steps.join(" ← "));

  const answers = (content: HomeContent) => new Map(content.faq.map((item) => [item.question, `${item.answer}|${item.questionEn ?? ""}|${item.answerEn ?? ""}`]));
  const was = answers(before), now = answers(after);
  for (const item of after.faq) if (!was.has(item.question)) changes.push({ what: "سؤال جديد", before: "مش موجود", after: `${item.question} ${item.answer}` });
  for (const item of before.faq) if (!now.has(item.question)) changes.push({ what: "سؤال اتشال", before: `${item.question} ${item.answer}`, after: "مش موجود" });
  for (const item of after.faq) {
    const old = before.faq.find((entry) => entry.question === item.question);
    if (old) add(`إجابة «${item.question}»`, [old.answer, old.questionEn, old.answerEn].filter(Boolean).join(" · "), [item.answer, item.questionEn, item.answerEn].filter(Boolean).join(" · "));
  }
  const shared = (content: HomeContent, other: ReadonlyMap<string, string>) => content.faq.filter((item) => other.has(item.question)).map((item) => item.question).join("، ");
  add("ترتيب الأسئلة", shared(before, now), shared(after, was));
  const shown = (content: HomeContent) => content.order.filter((section) => !content.hidden.includes(section)).map((section) => names.sections[section]).join("، ");
  add("الأقسام الظاهرة بالترتيب", shown(before), shown(after));
  return changes;
}
