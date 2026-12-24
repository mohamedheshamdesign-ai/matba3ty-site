// Real quantity tiers for the WhatsApp cart: stepping quantity up/down
// re-prices from the product's own combination table (200 cards cost the
// 200-tier price, not 2 × the 100 price). Only the products already in
// the cart are fetched (GET /api/v1/cart-tiers?ids=…), so the cart page
// payload stays a shell. Pure helpers, unit-tested with fake data.
import type { PublicCatalog } from "./pricing";

export interface CartTierProduct {
  id: string;
  slug: string;
  /** Choice group whose values carry the piece quantity. */
  quantityGroupId: string;
  quantityGroupName: string;
  quantities: { valueId: string; quantity: number; label: string }[];
  matrixGroupIds: string[];
  /** Combination table: selections key (groupId:valueId, sorted, "|")
   * to total price in EGP. */
  combos: { key: string; price: number }[];
  /** Flat add-on deltas for choices outside the matrix, keyed
   * "groupId:valueId"; null = unpriced (confirm on WhatsApp). */
  deltas: Record<string, number | null>;
}

type CatalogItem =
  | PublicCatalog["products"][number]
  | PublicCatalog["inquiries"][number];

const keyOf = (selections: { groupId: string; valueId: string }[]) =>
  selections.map((sel) => `${sel.groupId}:${sel.valueId}`).sort().join("|");

/** Tier data for the requested products only; products without a real
 * quantity choice or priced combinations are omitted (their cart line
 * keeps pack scaling / product-page quantity, never an invented tier). */
export function cartTiersFor(
  catalog: PublicCatalog,
  ids: readonly string[],
): CartTierProduct[] {
  const wanted = new Set(ids.slice(0, 20));
  const tiers: CartTierProduct[] = [];
  for (const product of [...catalog.products, ...catalog.inquiries] as CatalogItem[]) {
    if (!wanted.has(product.id) || product.saleMode === "quote") continue;
    const groups = product.customerChoices ?? [];
    const quantityGroup = groups.find((group) =>
      group.values.some((value) => value.quantity),
    );
    if (!quantityGroup) continue;
    const combos = (product.combinationPrices ?? [])
      .filter((entry) => Number(entry.price) > 0 && entry.selections?.length)
      .map((entry) => ({ key: keyOf(entry.selections), price: Number(entry.price) }));
    if (!combos.length) continue;
    const matrixGroupIds = product.priceMatrixGroupIds ?? [];
    const deltas: Record<string, number | null> = {};
    for (const group of groups) {
      if (matrixGroupIds.includes(group.id)) continue;
      for (const value of group.values) {
        const raw = value.priceDelta;
        deltas[`${group.id}:${value.id}`] =
          raw === "" || raw === null || raw === undefined || !Number.isFinite(Number(raw))
            ? null
            : Number(raw);
      }
    }
    tiers.push({
      id: product.id,
      slug: product.slug,
      quantityGroupId: quantityGroup.id,
      quantityGroupName: quantityGroup.name,
      quantities: quantityGroup.values
        .filter((value) => value.quantity)
        .map((value) => ({
          valueId: value.id,
          quantity: value.quantity!,
          label: value.label,
        }))
        .sort((a, b) => a.quantity - b.quantity),
      matrixGroupIds,
      combos,
      deltas,
    });
  }
  return tiers;
}

export interface CartTierLine {
  quantity: number;
  price: string;
  options: string;
  selectedChoices?: { groupId: string; valueId: string }[];
}

/** Step a cart line to the next/previous real quantity tier with the
 * same other choices. Returns the updated line fields, or null when
 * there is no priced tier in that direction (button stays disabled). */
export function stepCartTier<T extends CartTierLine>(
  item: T,
  tiers: CartTierProduct | undefined,
  direction: 1 | -1,
): { quantity: number; price: string; options: string; selectedChoices: { groupId: string; valueId: string }[] } | null {
  if (!tiers || !item.selectedChoices?.length) return null;
  const picks = item.selectedChoices;
  const outsideDelta = picks
    .filter(
      (pick) =>
        !tiers.matrixGroupIds.includes(pick.groupId) &&
        pick.groupId !== tiers.quantityGroupId,
    )
    .reduce<number | null>((sum, pick) => {
      if (sum === null) return null;
      const delta = tiers.deltas[`${pick.groupId}:${pick.valueId}`];
      return delta === null || delta === undefined ? null : sum + delta;
    }, 0);
  if (outsideDelta === null) return null;

  const priced = tiers.quantities
    .map((tier) => {
      const selections = picks
        .filter((pick) => tiers.matrixGroupIds.includes(pick.groupId))
        .map((pick) =>
          pick.groupId === tiers.quantityGroupId
            ? { groupId: pick.groupId, valueId: tier.valueId }
            : pick,
        );
      // Quantity group outside the matrix: price is combo + delta, the
      // combo key simply has no quantity selection.
      const combo = tiers.combos.find((entry) => entry.key === keyOf(selections));
      if (!combo) return null;
      const quantityDelta = tiers.matrixGroupIds.includes(tiers.quantityGroupId)
        ? 0
        : tiers.deltas[`${tiers.quantityGroupId}:${tier.valueId}`];
      if (quantityDelta === null || quantityDelta === undefined) return null;
      return { ...tier, total: combo.price + outsideDelta + quantityDelta };
    })
    .filter((tier): tier is NonNullable<typeof tier> => !!tier && tier.total > 0)
    .sort((a, b) => a.quantity - b.quantity);
  if (!priced.length) return null;

  const target =
    direction === 1
      ? priced.find((tier) => tier.quantity > item.quantity)
      : [...priced].reverse().find((tier) => tier.quantity < item.quantity);
  if (!target) return null;

  const selectedChoices = picks.map((pick) =>
    pick.groupId === tiers.quantityGroupId
      ? { groupId: pick.groupId, valueId: target.valueId }
      : pick,
  );
  if (!selectedChoices.some((pick) => pick.groupId === tiers.quantityGroupId))
    selectedChoices.push({ groupId: tiers.quantityGroupId, valueId: target.valueId });

  const segment = `${tiers.quantityGroupName}: ${target.label}`;
  const parts = item.options.split(" · ").filter(Boolean);
  const index = parts.findIndex((part) =>
    part.startsWith(`${tiers.quantityGroupName}:`),
  );
  if (index >= 0) parts[index] = segment;
  else parts.push(segment);

  return {
    quantity: target.quantity,
    price: String(Math.round(target.total * 100) / 100),
    options: parts.join(" · "),
    selectedChoices,
  };
}

/** Whether a priced tier exists in a direction (for button state). */
export function canStepCartTier(
  item: CartTierLine,
  tiers: CartTierProduct | undefined,
  direction: 1 | -1,
): boolean {
  return stepCartTier(item, tiers, direction) !== null;
}
