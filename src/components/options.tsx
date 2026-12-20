import { useId } from "react";
import type { LineInput } from "@/lib/schema";
import type { PublicCatalog } from "@/lib/pricing";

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

type Product = Pick<PublicCatalog["products"][number], "id" | "listed" | "packs" | "sizeIds" | "paperIds" | "sides" | "quantities" | "colors" | "turnaround"> & {
  combinationPrices?: { selections?: SelectedChoice[]; price: string }[];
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

function deltaText(value: CustomerChoiceValue): string {
  const delta = deltaOf(value);
  // Unpriced choices carry no per-value price claim either; the honest
  // unpriced state is shown once at product level, not on every value.
  if (delta === null) return "";
  // A zero delta is not a price claim while the product itself is still
  // unpriced, so it shows no label at all.
  if (delta === 0) return "";
  const amount = Math.abs(delta).toLocaleString("ar-EG-u-nu-latn", {
    maximumFractionDigits: 2,
  });
  return `${delta > 0 ? "+" : "−"}${amount} جنيه على إجمالي الطلب`;
}

export function CustomerChoices({
  groups,
  selected,
  onChange,
  disabled = false,
}: {
  groups: CustomerChoiceGroup[];
  selected: SelectedChoice[] | undefined;
  onChange: (selected: SelectedChoice[]) => void;
  disabled?: boolean;
}) {
  const uid = useId();
  const picks = normalizeSelections(groups, selected);
  if (!groups.length) return null;
  return (
    <div className="customer-choices">
      {groups.map((group) => {
        const current = picks.find((pick) => pick.groupId === group.groupId)!.valueId;
        return (
          <fieldset className="choice-group" key={group.groupId} disabled={disabled}>
            <legend>{group.name}</legend>
            {group.description && <p className="muted choice-description">{group.description}</p>}
            <div className="choice-options">
              {group.values.map((value) => (
                <label
                  key={value.id}
                  className={`choice-option${value.id === current ? " selected" : ""}`}
                >
                  <input
                    type="radio"
                    name={`${uid}-${group.groupId}`}
                    value={value.id}
                    checked={value.id === current}
                    onChange={() =>
                      onChange(
                        picks.map((pick) =>
                          pick.groupId === group.groupId
                            ? { ...pick, valueId: value.id }
                            : pick,
                        ),
                      )
                    }
                  />
                  <span className="choice-label">{value.label}</span>
                  {value.hint && <small className="choice-hint">{value.hint}</small>}
                  {deltaText(value) && (
                    <small className={`choice-delta${deltaOf(value) === null ? " unpriced" : ""}`}>
                      {deltaText(value)}
                    </small>
                  )}
                </label>
              ))}
            </div>
          </fieldset>
        );
      })}
    </div>
  );
}

export function firstLine(product: Product, includeCustomerChoices = true): ChoiceLine {
  const groups = includeCustomerChoices ? resolvedChoices(product) : [];
  // Open on the cheapest priced combination so the first price shown
  // matches the card «ابتداءً من» price instead of a pricier default.
  const cheapest = [...(product.combinationPrices ?? [])]
    .filter((entry) => Number(entry.price) > 0 && entry.selections?.length)
    .sort((a, b) => Number(a.price) - Number(b.price))[0];
  const opening = cheapest?.selections?.length
    ? normalizeSelections(groups, [
        ...defaultSelections(groups).filter(
          (pick) => !cheapest.selections!.some((sel) => sel.groupId === pick.groupId),
        ),
        ...cheapest.selections,
      ])
    : defaultSelections(groups);
  const derived = deriveLineFields(groups, opening);
  return {
    productId: product.id,
    sizeId: product.listed ? "pack" : product.sizeIds[0],
    paperId: product.listed ? "pack" : product.paperIds[0],
    sides: product.listed ? 1 : derived.sides ?? product.sides[0],
    quantity: derived.quantity ?? (product.listed ? 1 : product.quantities[0]),
    finishingIds: [],
    packId: product.listed ? product.packs[0]?.id : undefined,
    ink: product.colors?.[0],
    turnaround: product.turnaround?.[0],
    ...(groups.length ? { selectedChoices: opening } : {}),
  };
}
export function Options({
  product,
  line,
  change,
  includeCustomerChoices = true,
}: {
  product: Product;
  line: ChoiceLine;
  change: (line: ChoiceLine) => void;
  includeCustomerChoices?: boolean;
}) {
  const groups = includeCustomerChoices ? resolvedChoices(product) : [];
  return (
    <>
      {groups.length > 0 && (
        <CustomerChoices
          groups={groups}
          selected={line.selectedChoices}
          onChange={(selectedChoices) =>
            change({ ...line, ...deriveLineFields(groups, selectedChoices), selectedChoices })}
        />
      )}
      {product.listed && (
        <label className="field">
          اختار الباقة
          <select
            value={line.packId}
            onChange={(e) => change({ ...line, packId: e.target.value })}
          >
            {product.packs.map((p) => (
              <option value={p.id} key={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {/* With assigned customer choices the plain choices are the whole
          decision; ink/turnaround defaults still ride along on the line. */}
      {!groups.length && (
        [
          ["ink", "الألوان", product.colors],
          ["turnaround", "مدة التجهيز", product.turnaround],
        ] as const
      ).map(([key, label, choices]) =>
        choices?.length === 1 ? (
          <p key={key} className="field">
            <span>{label}</span>
            <strong>{choices[0]}</strong>
          </p>
        ) : choices?.length ? (
          <label key={key} className="field">
            {label}
            <select
              value={line[key]}
              onChange={(e) => change({ ...line, [key]: e.target.value })}
            >
              {choices.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        ) : null,
      )}
    </>
  );
}
