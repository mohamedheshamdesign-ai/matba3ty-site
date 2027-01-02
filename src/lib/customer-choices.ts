import type { z } from "zod";
import type {
  choiceGroupSchema,
  choiceValueSchema,
  customerChoiceAssignmentSchema,
  selectedChoiceSchema,
  ShopConfig,
} from "./schema";

export type CustomerChoiceValue = z.infer<typeof choiceValueSchema>;
export type CustomerChoiceGroup = z.infer<typeof choiceGroupSchema>;
export type CustomerChoiceAssignment = z.infer<
  typeof customerChoiceAssignmentSchema
>;
export type SelectedCustomerChoice = z.infer<typeof selectedChoiceSchema>;

export interface ResolvedCustomerChoiceValue {
  id: string;
  label: string;
  hint: string;
  /** Money string added once to the line total, "0" for no addition, or ""
   * when the choice is not priced yet (the line then needs a quote). */
  priceDelta: string;
  paperId: string;
  finishingIds: string[];
  sides?: 1 | 2;
  quantity?: number;
  /** The product's own picture for this choice. */
  image?: string;
}
export interface ResolvedCustomerChoiceGroup {
  id: string;
  name: string;
  description: string;
  defaultValueId: string;
  values: ResolvedCustomerChoiceValue[];
}
export interface ResolvedSelectedChoice {
  group: ResolvedCustomerChoiceGroup;
  value: ResolvedCustomerChoiceValue;
}
/** Technical snapshot of one selected choice, stored on orders/quotes. */
export interface SelectedChoiceSnapshot {
  groupId: string;
  groupName: string;
  valueId: string;
  valueLabel: string;
  priceDelta: string;
  paperId: string;
  paperName: string;
  finishing: { id: string; name: string }[];
  sides?: 1 | 2;
  quantity?: number;
}

type ChoiceConfig = Pick<ShopConfig, "choiceGroups">;
type ChoiceProduct = Pick<
  ShopConfig["products"][number],
  "customerChoices"
>;

/**
 * Editable starter library. Paper/finishing mappings start blank because the
 * master IDs and prices are the owner's to confirm in the dashboard; nothing
 * here is auto-assigned to any product. Fresh copies on every call so callers
 * can mutate the result safely.
 */
export function defaultChoiceGroups(): CustomerChoiceGroup[] {
  return [
    {
      id: "paper-type",
      name: "نوع الورق",
      description: "",
      active: true,
      defaultValueId: "paper-100",
      values: [
        { id: "paper-80", label: "80 جرام", hint: "خفيف للاستخدام اليومي", priceDelta: "", paperId: "", finishingIds: [] },
        { id: "paper-100", label: "100 جرام", hint: "اختيار مقترح", priceDelta: "", paperId: "", finishingIds: [] },
        { id: "paper-130", label: "130 جرام", hint: "أتقل وأمتن", priceDelta: "", paperId: "", finishingIds: [] },
        { id: "paper-coated", label: "كوشيه", hint: "ناعم ويبرز الألوان", priceDelta: "", paperId: "", finishingIds: [] },
      ],
    },
    {
      id: "card-paper",
      name: "ورق الكروت",
      description: "",
      active: true,
      defaultValueId: "card-paper-300",
      values: [
        { id: "card-paper-300", label: "كوشيه 300 جرام", hint: "اختيار مقترح", priceDelta: "0", paperId: "", finishingIds: [] },
        { id: "card-paper-350", label: "350 جرام", hint: "أتقل وأفخم — السعر يُأكد على واتساب", priceDelta: "", paperId: "", finishingIds: [] },
      ],
    },
    {
      id: "protection",
      name: "الحماية",
      description: "",
      active: true,
      defaultValueId: "no-lamination",
      values: [
        { id: "no-lamination", label: "بدون سيلوفان", hint: "", priceDelta: "0", paperId: "", finishingIds: [] },
        { id: "matte-lamination", label: "سيلوفان مطفي", hint: "حماية من غير لمعة", priceDelta: "", paperId: "", finishingIds: [] },
        { id: "gloss-lamination", label: "سيلوفان لامع", hint: "حماية بلمعة", priceDelta: "", paperId: "", finishingIds: [] },
      ],
    },
    {
      id: "sides",
      name: "الطباعة",
      description: "",
      active: true,
      defaultValueId: "two-sides",
      values: [
        { id: "one-side", label: "وش واحد", hint: "", priceDelta: "0", paperId: "", finishingIds: [], sides: 1 },
        { id: "two-sides", label: "وش وضهر", hint: "", priceDelta: "0", paperId: "", finishingIds: [], sides: 2 },
      ],
    },
    {
      id: "roll-up-size",
      name: "المقاس",
      description: "مقاسات شائعة للرول أب تناسب المعارض والمحلات.",
      active: true,
      defaultValueId: "rollup-85x200",
      values: [
        { id: "rollup-80x200", label: "80 × 200 سم", hint: "", priceDelta: "", paperId: "", finishingIds: [] },
        { id: "rollup-85x200", label: "85 × 200 سم", hint: "اختيار مقترح", priceDelta: "", paperId: "", finishingIds: [] },
        { id: "rollup-100x200", label: "100 × 200 سم", hint: "", priceDelta: "", paperId: "", finishingIds: [] },
        { id: "rollup-120x200", label: "120 × 200 سم", hint: "", priceDelta: "", paperId: "", finishingIds: [] },
        { id: "rollup-150x200", label: "150 × 200 سم", hint: "", priceDelta: "", paperId: "", finishingIds: [] },
      ],
    },
    {
      id: "quantity-small",
      name: "الكمية",
      description: "",
      active: true,
      defaultValueId: "qty-small-1",
      values: [1, 2, 5, 10].map((quantity) => ({
        id: `qty-small-${quantity}`,
        label: String(quantity),
        hint: "",
        priceDelta: "0",
        paperId: "",
        finishingIds: [],
        quantity,
      })),
    },
    {
      id: "quantity",
      name: "الكمية",
      description: "",
      active: true,
      defaultValueId: "qty-100",
      values: [100, 200, 500, 1000].map((quantity) => ({
        id: `qty-${quantity}`,
        label: String(quantity),
        hint: "",
        priceDelta: "0",
        paperId: "",
        finishingIds: [],
        quantity,
      })),
    },
  ];
}

/** Every picture a product keeps for its own choices. */
export const choiceImages = (product: Pick<ShopConfig["products"][number], "customerChoices">) =>
  (product.customerChoices ?? []).flatMap((item) => item.valueOverrides.flatMap(({ image }) => image ?? []));

/**
 * The choices a customer actually sees for a product: only active assigned
 * groups, only enabled values, with per-product label/hint/price overrides
 * applied and the default selection resolved (assignment default, then group
 * default, then the first enabled value).
 */
export function resolveCustomerChoices(
  config: ChoiceConfig,
  product: ChoiceProduct,
): ResolvedCustomerChoiceGroup[] {
  const groups = new Map(
    (config.choiceGroups ?? []).map((group) => [group.id, group]),
  );
  const resolved: ResolvedCustomerChoiceGroup[] = [];
  const seen = new Set<string>();
  for (const assignment of product.customerChoices ?? []) {
    if (seen.has(assignment.groupId)) continue;
    seen.add(assignment.groupId);
    const group = groups.get(assignment.groupId);
    if (!group || !group.active) continue;
    const overrides = new Map(
      (assignment.valueOverrides ?? []).map((override) => [
        override.valueId,
        override,
      ]),
    );
    const values: ResolvedCustomerChoiceValue[] = [];
    for (const value of group.values) {
      const override = overrides.get(value.id);
      if (override && override.enabled === false) continue;
      values.push({
        id: value.id,
        label: override?.label ?? value.label,
        hint: override?.hint ?? value.hint ?? "",
        priceDelta: override?.priceDelta ?? value.priceDelta ?? "",
        paperId: value.paperId ?? "",
        finishingIds: [...(value.finishingIds ?? [])],
        ...(value.sides ? { sides: value.sides } : {}),
        ...(value.quantity ? { quantity: value.quantity } : {}),
        ...(override?.image ? { image: override.image } : {}),
      });
    }
    if (!values.length) continue;
    const wanted = [assignment.defaultValueId, group.defaultValueId].find(
      (candidate) => candidate && values.some((value) => value.id === candidate),
    );
    resolved.push({
      id: group.id,
      name: group.name,
      description: group.description ?? "",
      defaultValueId: wanted ?? values[0].id,
      values,
    });
  }
  return resolved;
}

/**
 * Validates a submitted selection against the resolved groups: exactly one
 * value per assigned group, no extras, no duplicates. Throws a plain Arabic
 * error the caller can show or wrap.
 */
export function resolveSelectedChoices(
  resolved: ResolvedCustomerChoiceGroup[],
  selected: SelectedCustomerChoice[] | undefined,
): ResolvedSelectedChoice[] {
  const picks = selected ?? [];
  const byGroup = new Map<string, string>();
  for (const pick of picks) {
    if (byGroup.has(pick.groupId))
      throw new Error("راجع اختيارات المنتج وحاول تاني.");
    byGroup.set(pick.groupId, pick.valueId);
  }
  if (byGroup.size !== resolved.length)
    throw new Error("راجع اختيارات المنتج وحاول تاني.");
  return resolved.map((group) => {
    const value = group.values.find((item) => item.id === byGroup.get(group.id));
    if (!value) throw new Error("راجع اختيارات المنتج وحاول تاني.");
    return { group, value };
  });
}

/** Customer-language summary, e.g. "نوع الورق: 100 جرام · الكمية: 500". */
export function selectionSummary(selected: ResolvedSelectedChoice[]): string {
  return selected
    .map(({ group, value }) => `${group.name}: ${value.label}`)
    .join(" · ");
}

/** Summary from a stored snapshot (orders/quotes saved earlier). */
export function snapshotSummary(
  snapshot: SelectedChoiceSnapshot[] | undefined,
): string {
  return (snapshot ?? [])
    .map((item) => `${item.groupName}: ${item.valueLabel}`)
    .join(" · ");
}

/**
 * Builds the stored snapshot with customer labels plus the technical mapping
 * names/IDs, so staff see exactly what was chosen even if the library later
 * changes. Mapped IDs that no longer exist keep their ID and an empty name.
 */
export function snapshotSelectedChoices(
  config: Pick<ShopConfig, "papers" | "finishing">,
  selected: ResolvedSelectedChoice[],
): SelectedChoiceSnapshot[] {
  return selected.map(({ group, value }) => ({
    groupId: group.id,
    groupName: group.name,
    valueId: value.id,
    valueLabel: value.label,
    priceDelta: value.priceDelta,
    paperId: value.paperId,
    paperName:
      config.papers.find((paper) => paper.id === value.paperId)?.name ?? "",
    finishing: value.finishingIds.map((finishingId) => ({
      id: finishingId,
      name:
        config.finishing.find((item) => item.id === finishingId)?.name ?? "",
    })),
    ...(value.sides ? { sides: value.sides } : {}),
    ...(value.quantity ? { quantity: value.quantity } : {}),
  }));
}

/** One technical line for staff, built from a snapshot; "" when unmapped. */
export function technicalSummary(
  snapshot: SelectedChoiceSnapshot[] | undefined,
): string {
  const parts: string[] = [];
  for (const item of snapshot ?? []) {
    if (item.paperId)
      parts.push(`ورق ${item.paperName || item.paperId} (${item.paperId})`);
    for (const finishing of item.finishing)
      parts.push(`تشطيب ${finishing.name || finishing.id} (${finishing.id})`);
    if (item.sides) parts.push(item.sides === 2 ? "وش وضهر" : "وش واحد");
    if (item.quantity) parts.push(`كمية ${item.quantity}`);
  }
  return [...new Set(parts)].join(" · ");
}
