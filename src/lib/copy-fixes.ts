// Corrections the shop suggests for its own stored text. Two kinds: a
// misspelled name, and a sentence asking the customer to choose something the
// product page does not offer («اختار الحماية» with no such choice). Nothing
// here changes stored text by itself: the dashboard lists old → new and staff
// approve it.
import { resolveCustomerChoices } from "./customer-choices";
import { fixProductName } from "./display-text";
import type { ShopConfig } from "./schema";

type Product = ShopConfig["products"][number];

/** Promised word → the choice group that keeps the promise. Every product
 * asks for a quantity, so that word is always true. */
const PROMISES: Record<string, RegExp | true> = {
  "نوع الورق": /ورق/, "الورق": /ورق/, "الخامة": /خامة|ورق/, "الحماية": /حماية/,
  "التشطيب": /تشطيب|حماية/, "الطباعة": /طباعة|وش/, "المقاسات": /مقاس/, "المقاس": /مقاس/,
  "الألوان": /لون|ألوان/, "اللون": /لون|ألوان/, "الشكل": /شكل/, "الكمية": true,
};
const ENGLISH_PROMISES: Record<string, RegExp | true> = {
  "paper": /ورق/, "material": /خامة|ورق/, "protection": /حماية/, "finish": /تشطيب|حماية/,
  "sides": /طباعة|وش/, "size": /مقاس/, "colour": /لون|ألوان/, "color": /لون|ألوان/,
  "shape": /شكل/, "quantity": true,
};

const ARABIC_WORD = `(?:${Object.keys(PROMISES).join("|")})`;
const ARABIC = new RegExp(
  `((?:اختاري|اختار|حددي|حدد)\\s+)(${ARABIC_WORD}(?:(?:\\s*،\\s*(?:و\\s*)?|\\s+(?:و\\s*)?|و)${ARABIC_WORD})*)(?![\\u0621-\\u064A])`, "g");
const ENGLISH_WORD = `(?:(?:a|an|the|your)\\s+)?(?:${Object.keys(ENGLISH_PROMISES).join("|")})`;
const ENGLISH = new RegExp(
  `(\\b(?:Pick|Choose|Select)\\s+)(${ENGLISH_WORD}(?:\\s*(?:,\\s*and|,|and)\\s+${ENGLISH_WORD})*)\\b`, "gi");

interface Phrase { from: string; to: string; missing: string[] }

function phrases(text: string, groups: string[]): Phrase[] {
  const found: Phrase[] = [];
  const kept = (rule: RegExp | true | undefined) =>
    rule === true || (rule !== undefined && groups.some((name) => rule.test(name)));
  for (const [whole, verb, list] of text.matchAll(ARABIC)) {
    const words = list.match(new RegExp(ARABIC_WORD, "g")) ?? [];
    const good = words.filter((word) => kept(PROMISES[word]));
    if (good.length === words.length) continue;
    found.push({
      from: whole,
      to: verb + (good.length ? good : ["الكمية"]).join(" و"),
      missing: words.filter((word) => !good.includes(word)),
    });
  }
  for (const [whole, verb, list] of text.matchAll(ENGLISH)) {
    const words = list.match(new RegExp(ENGLISH_WORD, "gi")) ?? [];
    const good = words.filter((word) => kept(ENGLISH_PROMISES[word.split(/\s+/).at(-1)!.toLowerCase()]));
    if (good.length === words.length) continue;
    found.push({
      from: whole,
      to: verb + (!good.length || (good.length === 1 && good[0].toLowerCase() === "quantity") ? "a quantity"
        : good.length < 3 ? good.join(" and ") : `${good.slice(0, -1).join(", ")} and ${good.at(-1)}`),
      missing: words.filter((word) => !good.includes(word)),
    });
  }
  return found;
}

/** The names of what the customer can really pick on the product page. */
export function offeredChoices(config: ShopConfig, product: Product): string[] {
  const groups = resolveCustomerChoices(config, product).map((group) => group.name);
  if (groups.length) return groups;
  // Older products without choice groups offer the master lists directly.
  return [
    ...(product.paperIds.length ? ["الورق"] : []),
    ...(product.sizeIds.length ? ["المقاس"] : []),
    ...(product.finishingIds.length ? ["التشطيب"] : []),
    ...(product.sides.length ? ["الطباعة"] : []),
  ];
}

/** Words a text asks the customer to choose although nothing offers them. */
export const brokenPromises = (text: string, groups: string[]): string[] =>
  phrases(text, groups).flatMap((phrase) => phrase.missing);

export const withoutBrokenPromises = (text: string, groups: string[]): string =>
  phrases(text, groups).reduce((fixed, { from, to }) => fixed.replace(from, () => to), text);

const TEXT_FIELDS = ["description", "shortDescription", "seoDescription", "socialDescription",
  "englishDescription", "seoDescriptionEn"] as const;

export interface CopyFix {
  /** Stable within one version of the shop data. */
  key: string;
  kind: "product" | "category";
  id: string;
  field: "name" | typeof TEXT_FIELDS[number];
  /** Current name of the record, to know which one is meant. */
  owner: string;
  /** The changed words, for reading. The rest of a long text stays as it is. */
  from: string;
  to: string;
}

export function suggestedCopyFixes(config: ShopConfig): CopyFix[] {
  const fixes: CopyFix[] = [];
  for (const kind of ["product", "category"] as const)
    for (const { id, name } of kind === "product" ? config.products : config.categories) {
      const to = fixProductName(name);
      if (to !== name) fixes.push({ key: `${kind}:${id}:name`, kind, id, field: "name", owner: name, from: name, to });
    }
  for (const product of config.products) {
    const groups = offeredChoices(config, product);
    for (const field of TEXT_FIELDS) {
      const wrong = phrases(product[field] ?? "", groups);
      if (wrong.length)
        fixes.push({
          key: `product:${product.id}:${field}`, kind: "product", id: product.id, field, owner: product.name,
          from: wrong.map((phrase) => phrase.from).join(" … "), to: wrong.map((phrase) => phrase.to).join(" … "),
        });
    }
  }
  return fixes;
}

/** Applies approved suggestions only. The new text is worked out here again,
 * so a request can never write words of its own. */
export function withCopyFixes(config: ShopConfig, keys: string[]): { config: ShopConfig; applied: CopyFix[] } {
  const wanted = new Set(keys);
  const applied = suggestedCopyFixes(config).filter((fix) => wanted.has(fix.key));
  const next = structuredClone(config);
  for (const { kind, id, field } of applied) {
    const record = (kind === "product" ? next.products : next.categories).find((item) => item.id === id)!;
    if (field === "name") record.name = fixProductName(record.name);
    else {
      const product = record as Product;
      product[field] = withoutBrokenPromises(product[field]!, offeredChoices(config, product));
    }
  }
  return { config: next, applied };
}
