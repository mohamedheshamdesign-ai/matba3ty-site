import type { ZodError } from "zod";
import { fieldLabels, sectionLabels } from "./field-labels";

/** Cross-record rules carry an English code in the schema. */
const rules: [RegExp, string][] = [
  [/^Duplicate resource IDs/, "فيه كودين داخليين متكررين. غيّر كود واحد منهم."],
  [/^Duplicate product slugs/, "فيه منتجين بنفس الرابط. غيّر رابط واحد منهم."],
  [/^Duplicate discount codes/, "فيه كود خصم متكرر."],
  [/^Broken customer choices/, "فيه اختيار عميل مربوط بورق أو تشطيب اتحذف. راجعه من «اختيارات العميل»."],
  [/^Broken customer choice assignments/, "فيه منتج مربوط باختيار اتحذف. راجع اختياراته."],
  [/^Broken combination prices/, "جدول أسعار التركيبات مش مطابق لاختيارات المنتج."],
  [/^Review each pack price/, "راجع اسم وسعر وتكلفة وكود كل باقة قبل النشر."],
  [/^Unpriced paper or finishing/, "المنتج مربوط بورق أو تشطيب محذوف أو سعره صفر."],
  [/^Missing category/, "فيه منتج مربوط بتصنيف اتحذف. انقل المنتج لتصنيف تاني الأول."],
];

type Named = { name?: unknown; code?: unknown };

/** Turns the first validation problem into one sentence that says which
 * record and which field to look at. `value` is the config that was checked. */
export function explainConfigError(error: ZodError, value: unknown): string {
  const issue = error.issues[0];
  const [section, index, ...rest] = issue.path;
  const list = (value as Record<string, unknown> | null)?.[String(section)];
  const record = Array.isArray(list) ? (list[Number(index)] as Named | undefined) : undefined;
  const rule = rules.find(([pattern]) => pattern.test(issue.message));
  if (rule) {
    const id = issue.message.split(": ")[1];
    const products = (value as { products?: { id: string; name: string }[] } | null)?.products;
    const name = products?.find((item) => item.id === id)?.name;
    return `${name ? `«${name}»: ` : ""}${rule[1]}`;
  }
  const field = [...(record ? rest : [index, ...rest])].reverse()
    .find((part) => typeof part === "string" && fieldLabels[part]) as string | undefined;
  const reason = issue.code === "too_small" ? "القيمة ناقصة أو أصغر من المسموح"
    : issue.code === "too_big" ? "القيمة أطول أو أكبر من المسموح"
    : field === "slug" || field === "id" ? "استخدم حروف إنجليزية صغيرة وأرقام وشرطات بس"
    : issue.code === "invalid_type" ? "القيمة ناقصة أو مش رقم"
    : issue.code === "invalid_format" && field && /cost|price|fee|charge|minimum/i.test(field)
      ? "اكتب رقم بس، زي 12.5"
    : "القيمة مش مقبولة";
  const place = [
    sectionLabels[String(section)],
    record && (record.name || record.code) ? `«${String(record.name || record.code)}»` : undefined,
    field ? fieldLabels[field] : undefined,
  ].filter(Boolean).join(" · ");
  return `${place || "البيانات"}: ${reason}.`;
}
