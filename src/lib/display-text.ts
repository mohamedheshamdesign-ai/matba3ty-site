// Customer-facing spelling/grammar normalisation for stored product names
// and image alt text. Slugs and dashboard records are untouched; this only
// fixes how names read on the storefront (owner catalog, 2026-12-20 review:
// روشيتات/استكرات/اغلفة/فيليكس/اكلاشيهات and templated alt text such as
// «علب مطبوعة مطبوعة» / «تصميم لوجو مطبوعة»).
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

export function fixProductName(name: string): string {
  let fixed = name;
  for (const [pattern, replacement] of NAME_FIXES) fixed = fixed.replace(pattern, replacement);
  return fixed.replace(/\s+/g, " ").trim();
}

export function fixImageAlt(alt: string | undefined): string | undefined {
  if (!alt) return alt;
  let fixed = fixProductName(alt);
  fixed = fixed.replace(/مطبوعة مطبوعة/g, "مطبوعة").replace(/مطبوع مطبوع/g, "مطبوع");
  // Design services are not «مطبوعة»: «تصميم لوجو مطبوعة بجودة عالية» reads wrong.
  fixed = fixed.replace(/^(تصميم [^—]*?)\s+مطبوعة(?=\s|—|$)/, "$1");
  return fixed;
}
