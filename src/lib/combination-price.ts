// One reading of the public price table for the product page, the cart
// tiers and the tests: the priced combination plus the additions of the
// choices that sit outside it. A choice without a price makes the whole
// line "confirmed on WhatsApp"; it is never treated as zero.
import { addMoney, priceOf } from "./money";

export type Selection = { groupId: string; valueId: string };

export interface PriceTable {
  priceMatrixGroupIds?: string[];
  combinationPrices?: { selections?: Selection[]; price: string }[];
  customerChoices?: {
    id?: string;
    groupId?: string;
    values: { id: string; priceDelta?: string | number | null }[];
  }[];
}

/** Order-independent key of a set of choices. */
export const selectionKey = (selections: readonly Selection[]) =>
  selections.map((item) => `${item.groupId}:${item.valueId}`).sort().join("|");

export function combinationPriceFor(
  table: PriceTable,
  picks: readonly Selection[],
): number | null {
  const inside = new Set(table.priceMatrixGroupIds ?? []);
  const key = selectionKey(picks.filter((pick) => inside.has(pick.groupId)));
  const base = priceOf(
    table.combinationPrices?.find((entry) => selectionKey(entry.selections ?? []) === key)?.price,
  );
  if (base === null) return null;
  const additions = picks
    .filter((pick) => !inside.has(pick.groupId))
    .map((pick) => table.customerChoices
      ?.find((group) => (group.groupId ?? group.id) === pick.groupId)
      ?.values.find((value) => value.id === pick.valueId)?.priceDelta);
  return priceOf(addMoney(base, ...additions));
}

/** The cheapest combination that has a price: what a product opens with. */
export const cheapestCombination = <T extends { selections?: Selection[]; price: string }>(entries: T[] | undefined): T | undefined =>
  [...(entries ?? [])].filter((entry) => Number(entry.price) > 0 && entry.selections?.length)
    .sort((a, b) => Number(a.price) - Number(b.price))[0];
