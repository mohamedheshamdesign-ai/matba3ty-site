/** The approved first words of the home page (owner, 2026-12-30), shared by
 * the page and its editor. Text the shop was seeded with is replaced;
 * anything the owner writes in the dashboard wins. */
export const SLOGAN = "الطباعة من غير تعقيد";
export const LEAD = "كروت وفلايرات واستيكرز وتغليف وكل مطبوعات شغلك من مكان واحد. اختار منتجك واطلب على واتساب.";
/** The words at the foot of every page until the owner writes their own. */
export const FOOTER_LINE = "اطبع كل حاجة من مكان واحد — اختار، شوف السعر، واطلب على واتساب.";
export const SECTORS_TITLE = "بتطبع لمين؟";
const FIRST_HEADLINES = ["اطبع كل حاجة من مكان واحد", "مطبوعات تليق بشغلك. وعلى ذوقك.", "أسرع طباعة بدون تعقيد"];
const FIRST_LEADS = [
  "اختار التفاصيل اللي تناسب شغلك، وارفع تصميمك وإحنا نراجع الملف.",
  "اختار مطبوعاتك وحدّد الكمية عشان تحسب السعر بالجنيه. محتار في المقاس أو الخامة؟ ابعت لنا فكرتك للتسعير.",
];

export function homeCopy(headline?: string, description?: string) {
  const written = headline?.trim(), lead = description?.trim();
  return {
    headline: !written || FIRST_HEADLINES.includes(written) ? SLOGAN : written,
    lead: !lead || FIRST_LEADS.includes(lead) ? LEAD : lead,
  };
}
