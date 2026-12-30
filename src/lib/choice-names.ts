import type { ShopConfig } from "./schema";

// Several choice groups share a name the customer should keep seeing
// («المقاس», «الكمية»). The team tells them apart by a second name that only
// the dashboard shows. Nothing is merged and nothing changes in the shop.

type Group = ShopConfig["choiceGroups"][number];
type Named = Pick<Group, "name" | "staffName">;

/** The name the team reads: «المقاس (رول أب)». */
export const groupLabel = (group: Named) =>
  group.staffName ? `${group.name} (${group.staffName})` : group.name;

const same = (a: Named, b: Named) => !!a.name.trim() && groupLabel(a).trim() === groupLabel(b).trim();
export const sharesName = (group: Group, groups: Group[]) => groups.filter((item) => same(item, group)).length > 1;

/** Ideas for the groups that share a name, made only from what they hold and
 * where they are used. */
export function suggestStaffNames(config: Pick<ShopConfig, "categories" | "products">, groups: Group[]): Map<string, string> {
  const ideas = new Map<string, string>();
  const range = (group: Group) => group.values.length > 1
    ? `من ${group.values[0].label} لـ ${group.values.at(-1)!.label}` : group.values[0]?.label ?? "";
  for (const group of groups) {
    if (!sharesName(group, groups)) continue;
    const products = config.products.filter((product) => product.customerChoices.some((choice) => choice.groupId === group.id));
    const categories = new Set(products.map((product) => product.categoryId));
    const category = categories.size === 1 && config.categories.find((item) => item.id === [...categories][0])?.name;
    const idea = group.values.every((value) => value.quantity) ? range(group)
      : products.length === 1 ? products[0].name
        : category || (products.length ? `${products[0].name} وغيرها` : range(group));
    ideas.set(group.id, idea);
  }
  // Two groups may still read alike, so the values settle it.
  const seen = [...ideas.entries()].map(([id, idea]) => `${groups.find((group) => group.id === id)!.name}|${idea}`);
  let at = 0;
  for (const [id, idea] of [...ideas]) {
    const key = seen[at++];
    const group = groups.find((item) => item.id === id)!;
    if (seen.filter((item) => item === key).length > 1) ideas.set(id, `${idea}، ${range(group)}`);
    ideas.set(id, ideas.get(id)!.slice(0, 80));
  }
  return ideas;
}

const weight = /\d+\s*(جرام|جم|g\b)/i;
/** Labels without a weight in a group that lists weights: «كوشيه» is a kind
 * of paper, so the customer cannot tell how heavy it is. */
export function missingWeights(group: Pick<Group, "values">): string[] {
  const without = group.values.filter((value) => !weight.test(value.label));
  return without.length && without.length < group.values.length ? without.map((value) => value.label) : [];
}
