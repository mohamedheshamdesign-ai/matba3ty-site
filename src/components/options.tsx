import { readPrintSize } from "@/lib/size-guide";
import type { LineInput } from "@/lib/schema";
import type { PublicCatalog } from "@/lib/pricing";
import { cheapestCombination } from "@/lib/combination-price";

// Customer-choice layer (core contract): the public catalog resolves each
// product's assigned choice groups to plain-language groups. A blank/null
// priceDelta means the choice is not priced yet, so any line using it is
// confirmed on WhatsApp instead of showing an invented total. "0" is a
// priced choice that adds nothing.
export type SelectedChoice = { groupId: string; valueId: string };
export type CustomerChoiceValue = {
  id: string;
  label: string;
  hint?: string;
  priceDelta?: string | number | null;
  // Plain mapping the public catalog may expose so the line's base fields
  // follow the customer's pick (core still validates authoritatively).
  sides?: 1 | 2;
  quantity?: number;
};
export type CustomerChoiceGroup = {
  groupId: string;
  name: string;
  description?: string;
  defaultValueId?: string;
  values: CustomerChoiceValue[];
};
export type ChoiceLine = LineInput & { selectedChoices?: SelectedChoice[] };

type FullProduct = PublicCatalog["products"][number];
type Product = { id: string; packs?: { id: string }[] } & Partial<Pick<FullProduct,
  "listed" | "sizeIds" | "paperIds" | "sides" | "quantities" | "colors">> & {
  combinationPrices?: { selections?: SelectedChoice[]; price: string }[];
  startingPriceUnit?: string;
};

// Defensive shape check: dashboard products carry raw assignments
// ({ groupId, valueOverrides }) without resolved values, and must not render
// as customer choices. Only resolved groups with values qualify.
export function resolvedChoices(product: unknown): CustomerChoiceGroup[] {
  const groups = (product as { customerChoices?: unknown } | null)?.customerChoices;
  if (!Array.isArray(groups)) return [];
  const resolved: CustomerChoiceGroup[] = [];
  for (const group of groups) {
    if (!group || typeof group !== "object") continue;
    // Public catalog groups carry `id`; accept `groupId` too and normalize.
    const candidate = group as Partial<CustomerChoiceGroup> & { id?: unknown };
    const groupId = typeof candidate.groupId === "string" && candidate.groupId
      ? candidate.groupId
      : typeof candidate.id === "string" && candidate.id ? candidate.id : "";
    if (!groupId || typeof candidate.name !== "string" || !candidate.name ||
        !Array.isArray(candidate.values) || !candidate.values.length ||
        !candidate.values.every((value) =>
          !!value && typeof value.id === "string" && !!value.id &&
          typeof value.label === "string" && !!value.label))
      continue;
    resolved.push({ ...candidate, groupId } as CustomerChoiceGroup);
  }
  return resolved;
}

// Derive the line's base sides/quantity from selected values that expose
// that mapping, so hidden technical controls never go stale.
export function deriveLineFields(
  groups: CustomerChoiceGroup[],
  selected: SelectedChoice[] | undefined,
): { sides?: 1 | 2; quantity?: number } {
  const derived: { sides?: 1 | 2; quantity?: number } = {};
  for (const pick of normalizeSelections(groups, selected)) {
    const value = groups
      .find((group) => group.groupId === pick.groupId)
      ?.values.find((item) => item.id === pick.valueId);
    if (value?.sides) derived.sides = value.sides;
    if (value?.quantity) derived.quantity = value.quantity;
  }
  return derived;
}

export function saleModeOf(product: unknown): "quote" | "detailed" {
  return (product as { saleMode?: unknown } | null)?.saleMode === "quote"
    ? "quote"
    : "detailed";
}

export function defaultValueId(group: CustomerChoiceGroup): string {
  return group.values.some((value) => value.id === group.defaultValueId)
    ? group.defaultValueId!
    : group.values[0].id;
}

export function defaultSelections(groups: CustomerChoiceGroup[]): SelectedChoice[] {
  return groups.map((group) => ({ groupId: group.groupId, valueId: defaultValueId(group) }));
}

// Fill any missing/invalid selection with the recommended default so the
// product is orderable without opening anything.
export function normalizeSelections(
  groups: CustomerChoiceGroup[],
  selected: SelectedChoice[] | undefined,
): SelectedChoice[] {
  return groups.map((group) => {
    const picked = selected?.find((item) => item.groupId === group.groupId);
    return {
      groupId: group.groupId,
      valueId: group.values.some((value) => value.id === picked?.valueId)
        ? picked!.valueId
        : defaultValueId(group),
    };
  });
}

export function deltaOf(value: CustomerChoiceValue): number | null {
  if (value.priceDelta === null || value.priceDelta === undefined || value.priceDelta === "")
    return null;
  const amount = Number(value.priceDelta);
  return Number.isFinite(amount) ? amount : null;
}

// Total priced delta for a selection, or null when any selected choice is
// unpriced (the honest "confirmed on WhatsApp" state).
export function selectionDelta(
  groups: CustomerChoiceGroup[],
  selected: SelectedChoice[] | undefined,
): number | null {
  if (!groups.length) return 0;
  let total = 0;
  for (const pick of normalizeSelections(groups, selected)) {
    const group = groups.find((item) => item.groupId === pick.groupId)!;
    const value = group.values.find((item) => item.id === pick.valueId)!;
    const delta = deltaOf(value);
    if (delta === null) return null;
    total += delta;
  }
  return total;
}

export function choiceLabels(
  groups: CustomerChoiceGroup[],
  selected: SelectedChoice[] | undefined,
): string[] {
  return normalizeSelections(groups, selected).map((pick) => {
    const group = groups.find((item) => item.groupId === pick.groupId)!;
    const value = group.values.find((item) => item.id === pick.valueId)!;
    return `${group.name}: ${value.label}`;
  });
}

/** The choice whose size the shown price names: «للوحدة 80×200 سم». */
function pricedChoice(group: CustomerChoiceGroup, unit?: string): SelectedChoice | undefined {
  const size = readPrintSize(unit);
  const value = size && group.values.find((item) => {
    const own = readPrintSize(item.label);
    return own && Math.abs(own.width - size.width) < 0.1 && Math.abs(own.height - size.height) < 0.1;
  });
  return value ? { groupId: group.groupId, valueId: value.id } : undefined;
}

/** What a product opens with, wherever it is ordered or asked about: the
 * choice its shown price was made for. That is the cheapest priced
 * combination, or the size a typed starting price names. */
export function openingSelections(
  product: Pick<Product, "combinationPrices" | "startingPriceUnit"> | undefined, groups: CustomerChoiceGroup[],
): SelectedChoice[] {
  const cheapest = cheapestCombination(product?.combinationPrices)?.selections;
  return normalizeSelections(groups, cheapest?.length ? cheapest
    : groups.flatMap((group) => pricedChoice(group, product?.startingPriceUnit) ?? []));
}

export function firstLine(product: Product, includeCustomerChoices = true): ChoiceLine {
  const groups = includeCustomerChoices ? resolvedChoices(product) : [];
  const opening = openingSelections(product, groups);
  const derived = deriveLineFields(groups, opening);
  return {
    productId: product.id,
    // Products priced by choices or packs have no technical size/paper of
    // their own; "pack" is the neutral value the server expects for them.
    sizeId: product.listed ? "pack" : product.sizeIds?.[0] ?? "pack",
    paperId: product.listed ? "pack" : product.paperIds?.[0] ?? "pack",
    sides: product.listed ? 1 : derived.sides ?? product.sides?.[0] ?? 1,
    quantity: derived.quantity ?? (product.listed ? 1 : product.quantities?.[0] ?? 1),
    finishingIds: [],
    packId: product.listed ? product.packs?.[0]?.id : undefined,
    ink: product.colors?.[0],
    ...(groups.length ? { selectedChoices: opening } : {}),
  };
}
