// Customer-facing spelling/grammar normalisation for stored product names
// and image alt text. Slugs and dashboard records are untouched; this only
// fixes how names read on the storefront (owner catalog, 2026-12-20 review:
// روشيتات/استكرات/اغلفة/فيليكس/اكلاشيهات and templated alt text such as
// «علب مطبوعة مطبوعة» / «تصميم لوجو مطبوعة» / «بجودة عالية»).
const NAME_FIXES: [RegExp, string][] = [
  [/روشيتات/g, "روشتات"],
  [/استيكرات/g, "استيكر"],
  [/استكرات/g, "استيكر"],
  [/اغلفة/g, "أغلفة"],
  [/فيليكس/g, "فليكس"],
  [/اكلاشيهات/g, "أكلاشيهات"],
  [/\(\s*بانر مضئ\s*\)/g, "(بانر مضيء)"],
  [/مضئ(?=\s|$)/g, "مضيء"],
];

/** «الأكثر طلبًا» is a sales-data claim the shop cannot back up, so stored
 * copy carrying that exact claim reads «اختيار مقترح» instead (owner
 * decision 2026-12-21). Only the exact claim is replaced; every other word
 * the owner wrote stays untouched. */
export function fixSalesClaim(text: string): string {
  return text
    .replace(/الأكثر طلبًا/g, "اختيار مقترح")
    .replace(/الأكثر طلبا/g, "اختيار مقترح");
}

export function fixProductName(name: string): string {
  let fixed = fixSalesClaim(name);
  // Stored names stay as they are until staff approve the corrections listed
  // on the dashboard's products page (copy-fixes.ts). Until then this keeps
  // the shop, quotes and orders reading the same name.
  for (const [pattern, replacement] of NAME_FIXES) fixed = fixed.replace(pattern, replacement);
  return fixed.replace(/\s+/g, " ").trim();
}

/** Old imported packs carry the form's own placeholder («كام x كام user will
 * enter») where the customer was meant to write a value. The stored pack
 * stays as it is; customers read a plain phrase instead. */
export function fixPackName(name: string): string {
  return name
    .replace(/كام\s*[x×]\s*كام\s*user will enter/gi, "المقاس حسب طلبك")
    .replace(/ما تريد تصميمه\s*user will enter/gi, "التصميم حسب طلبك")
    .replace(/\s*user will enter/gi, " حسب طلبك")
    .replace(/\s+/g, " ").trim();
}

/** «استيكر مطبوعة من مطبعتي في مصر» was written by a template that knew neither
 * the word's gender nor whether the name already said it. */
export function fixImageAlt(alt: string | undefined, name = ""): string | undefined {
  if (!alt) return alt;
  let fixed = fixProductName(alt);
  fixed = fixed.replace(/مطبوعة مطبوعة/g, "مطبوعة").replace(/مطبوع مطبوع/g, "مطبوع");
  // «بجودة عالية» is an unproven templated claim (I-24): drop it from
  // stored alt text at display time; the rest of the alt stays as written.
  fixed = fixed.replace(/\s*بجودة عالية(?=\s|$)/g, "");
  // Design services are not «مطبوعة»: «تصميم لوجو مطبوعة بجودة عالية» reads wrong.
  fixed = fixed.replace(/^(تصميم [^—]*?)\s+مطبوعة(?=\s|—|$)/, "$1");
  const made = /^([^—،]+?) من مطبعتي(?: في مصر)?$/.exec(fixed);
  if (made) {
    const plain = made[1].replace(/(\s+مطبوع(ة|ات)?)+$/, ""), own = fixProductName(name);
    fixed = `${own.startsWith(plain) ? own : plain} من مطبعتي`;
  }
  return fixed;
}

/** One digit style on screen: Arabic-Indic digits become 0-9. */
export const plainDigits = (text = "") =>
  text.trim().replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 1632));

/** Keep numeric ranges (2–3) reading left-to-right inside Arabic text. */
export function isolateRanges(text: string): string {
  return text.replace(/(\d+)–(\d+)/g, "\u2066$1–$2\u2069");
}
