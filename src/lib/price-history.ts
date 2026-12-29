import { startingPriceInfo } from "./discovery";
import type { ShopConfig } from "./schema";

/** One saved dashboard change. Only the records that changed are kept, on
 * both sides: a full copy of the catalog on every save made the single shop
 * document grow by more than a megabyte each time. */
export interface PriceHistoryEntry {
  id: string;
  date: string;
  actor: string;
  changed: (keyof ShopConfig)[];
  before: Partial<ShopConfig>;
  after: Partial<ShopConfig>;
}
type FullEntry = Omit<PriceHistoryEntry, "changed"> & { changed?: undefined };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const idOf = (item: unknown) => (item as { id?: unknown } | null)?.id;

export function configChange(
  before: Partial<ShopConfig>, after: Partial<ShopConfig>,
): Pick<PriceHistoryEntry, "changed" | "before" | "after"> {
  // Earlier versions of the site read `papers` on every entry without checking,
  // so it is always present: going back to one must not break the dashboard.
  const change = {
    changed: [] as (keyof ShopConfig)[],
    before: { papers: [] } as Record<string, unknown>,
    after: { papers: [] } as Record<string, unknown>,
  };
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)]) as Set<keyof ShopConfig>) {
    const [old, next] = [before[key] as unknown, after[key] as unknown];
    if (same(old, next)) continue;
    change.changed.push(key);
    if (Array.isArray(old) && Array.isArray(next) && [...old, ...next].every((item) => typeof idOf(item) === "string")) {
      const oldById = new Map(old.map((item) => [idOf(item), item]));
      const nextById = new Map(next.map((item) => [idOf(item), item]));
      change.before[key] = old.filter((item) => !same(item, nextById.get(idOf(item))));
      change.after[key] = next.filter((item) => !same(item, oldById.get(idOf(item))));
    } else {
      change.before[key] = old;
      change.after[key] = next;
    }
  }
  return change as Pick<PriceHistoryEntry, "changed" | "before" | "after">;
}

/** Shrink entries written before `changed` existed. Nothing is lost: what is
 * dropped is identical on both sides. */
export function compactHistory(entries: (PriceHistoryEntry | FullEntry)[]): PriceHistoryEntry[] {
  return entries.map((entry) => entry.changed
    ? entry as PriceHistoryEntry
    : { ...entry, ...configChange(entry.before ?? {}, entry.after ?? {}) });
}

/** The price moves worth showing on one history row. */
export function priceMoves(entry: PriceHistoryEntry): { name: string; from: string; to: string }[] {
  const papers = (entry.after.papers ?? []).flatMap((paper) => {
    const old = entry.before.papers?.find((item) => item.id === paper.id);
    return old && old.pricePerUnit !== paper.pricePerUnit
      ? [{ name: paper.name, from: old.pricePerUnit, to: paper.pricePerUnit }]
      : [];
  });
  const products = (entry.after.products ?? []).flatMap((product) => {
    const old = entry.before.products?.find((item) => item.id === product.id);
    if (!old) return [];
    const [from, to] = [old, product].map((item) => startingPriceInfo({ ...item, customerChoices: undefined, packs: item.combinationPrices?.length ? [] : item.packs })?.price);
    return from === to ? [] : [{ name: product.name, from: from ? String(from) : "بدون سعر", to: to ? String(to) : "بدون سعر" }];
  });
  return [...papers, ...products];
}
