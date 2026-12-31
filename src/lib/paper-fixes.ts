// Paper corrections waiting for the owner (review of 30 December 2026). Cards,
// folders, covers and menus came from the import with office paper as their
// suggested choice, and «كوشيه» came with no weight. Nothing here changes the
// shop by itself: the dashboard lists old → new per product and the owner
// approves. No price moves: the shown price stays on the paper they name, and
// every other weight is confirmed on WhatsApp until it has a price of its own.
import { resolveCustomerChoices, defaultChoiceGroups, type CustomerChoiceGroup } from "./customer-choices";
import type { ShopConfig } from "./schema";
import { isShown } from "./product-visibility";
import { choiceOfSize } from "./size-guide";

type Product = ShopConfig["products"][number];

const OFFICE = "paper-type";
const COATED = "paper-coated";
export const REMOVE = "remove";
const SUGGESTED = "اختيار مقترح";
const UNPRICED = "السعر يُأكد على واتساب";

const heavyPaper = (): CustomerChoiceGroup => ({
  id: "heavy-paper", name: "نوع الورق", staffName: "كوشيه تقيل", description: "", active: true,
  defaultValueId: "heavy-paper-300",
  values: [200, 250, 300].map((gsm) => ({
    id: `heavy-paper-${gsm}`, label: `كوشيه ${gsm} جرام`, hint: "", priceDelta: "", paperId: "", finishingIds: [],
  })),
});
const cardPaper = () => defaultChoiceGroups().find((group) => group.id === "card-paper")!;

/** Which stiff paper list each product takes instead of office paper. */
const STIFF: Record<string, "card-paper" | "heavy-paper"> = Object.fromEntries([
  ...["thank-you", "appointment", "loyalty-cards", "postcards", "greeting-cards", "gift-certificates",
    "printing-invitations", "event-invitations", "sebaa-invitations", "place-cards", "instruction-cards",
    "gift-tags", "hang-tags", "bookmarks"].map((id) => [id, "card-paper"]),
  ...["printing-presentation-folders", "notebook-covers-printing", "printing-menus", "certificates-printing",
    "rack-cards", "door-hangers", "table-tents", "tickets-vouchers"].map((id) => [id, "heavy-paper"]),
]);
export const stiffPaperProducts = Object.keys(STIFF);

/** Weights the shop already lists in its own paper prices. */
const COATED_WEIGHTS = [90, 115, 130, 150, 170, 200, 250, 300];

export const paperWeight = (label: string): number | null =>
  Number(label.match(/(\d{2,3})\s*(?:جرام|جم)/)?.[1]) || null;

export interface PaperFix {
  /** `stiff:<product>`, `coated:<product>` or `size:<product>`. */
  key: string;
  /** «size»: the page opens on a size other than the one the price is for. */
  kind: "stiff" | "coated" | "size";
  id: string;
  name: string;
  /** What the customer is offered today. */
  from: string;
  options: { id: string; label: string }[];
  suggested: string;
  /** Today's lowest price for 100, to answer «on which paper?». */
  price: string;
  /** For «كوشيه»: what is added to the price when it is chosen. */
  addition?: string;
}

/** The owner's own wording, or a paper they switched off, is their decision. */
const edited = (assignment: Product["customerChoices"][number]) => assignment.valueOverrides.some((item) =>
  item.label !== undefined || item.hint !== undefined || (item.enabled === false && item.valueId !== "paper-80"));

function priceOfHundred(config: ShopConfig, product: Product): string {
  const hundred = new Set(config.choiceGroups.flatMap((group) =>
    group.values.filter((value) => value.quantity === 100).map((value) => `${group.id}:${value.id}`)));
  const prices = product.combinationPrices
    .filter((entry) => Number(entry.price) > 0 && entry.selections.some((item) => hundred.has(`${item.groupId}:${item.valueId}`)))
    .map((entry) => Number(entry.price));
  return prices.length ? String(Math.min(...prices)) : "";
}

/** A typed price that names a size speaks for that size alone, so it is the one
 * the product should open on. */
function openingSize(config: ShopConfig, product: Product): PaperFix | undefined {
  if (product.combinationPrices.length || !(Number(product.startingPrice) > 0)) return;
  for (const group of resolveCustomerChoices(config, product)) {
    const priced = group.values.find((value) => value.id === choiceOfSize(group.values, product.startingPriceUnit));
    const now = group.values.find((value) => value.id === group.defaultValueId);
    if (priced && now && priced !== now) return {
      key: `size:${product.id}`, kind: "size", id: product.id, name: product.name, from: now.label, price: product.startingPrice, suggested: priced.id,
      options: [{ id: priced.id, label: priced.label }],
    };
  }
}

export function suggestedPaperFixes(config: ShopConfig): PaperFix[] {
  const fixes: PaperFix[] = [];
  // Drafts wait: nobody sees their paper until they are published.
  for (const product of config.products.filter(isShown)) {
    const opening = openingSize(config, product);
    if (opening) fixes.push(opening);
    const assignment = product.customerChoices.find((item) => item.groupId === OFFICE);
    const group = assignment && resolveCustomerChoices(config, product).find((item) => item.id === OFFICE);
    if (!assignment || !group) continue;
    const base = { id: product.id, name: product.name, price: priceOfHundred(config, product) };
    const stiff = STIFF[product.id];
    // A paper inside the price table has a price per weight already.
    if (stiff && !edited(assignment) && !product.priceMatrixGroupIds.includes(OFFICE)
      && !product.customerChoices.some((item) => item.groupId === stiff)) {
      const target = config.choiceGroups.find((item) => item.id === stiff) ?? (stiff === "card-paper" ? cardPaper() : heavyPaper());
      const options = target.values.filter((value) => (paperWeight(value.label) ?? 0) >= 200).map(({ id, label }) => ({ id, label }));
      if (!options.length) continue;
      // The product's own cost sheet already names a paper; follow it when it is stiff enough.
      const sheet = config.papers.find((paper) => paper.id === product.autoPricing?.paperId);
      const wanted = sheet?.gsm ?? 300;
      fixes.push({
        ...base, key: `stiff:${product.id}`, kind: "stiff", options,
        from: group.values.find((value) => value.id === group.defaultValueId)!.label,
        suggested: (options.find((option) => paperWeight(option.label) === wanted) ?? options.find((option) => paperWeight(option.label) === 300) ?? options[0]).id,
      });
      continue;
    }
    const coated = group.values.find((value) => value.id === COATED);
    const override = assignment.valueOverrides.find((item) => item.valueId === COATED);
    if (coated && !paperWeight(coated.label) && !override?.label && !override?.hint)
      fixes.push({
        ...base, key: `coated:${product.id}`, kind: "coated", from: coated.label, suggested: REMOVE, addition: coated.priceDelta,
        options: [
          ...(group.values.length > 1 ? [{ id: REMOVE, label: "شيل الاختيار" }] : []),
          ...COATED_WEIGHTS.map((gsm) => ({ id: String(gsm), label: `كوشيه ${gsm} جرام` })),
        ],
      });
  }
  return fixes;
}

/** Applies approved lines only, with the paper the owner picked for each. The
 * lines are worked out here again, so a request can only pick from the list. */
export function withPaperFixes(config: ShopConfig, picks: { key: string; paper: string }[]): { config: ShopConfig; applied: PaperFix[] } {
  const wanted = new Map(picks.map((pick) => [pick.key, pick.paper]));
  const applied = suggestedPaperFixes(config).filter((fix) => fix.options.some((option) => option.id === wanted.get(fix.key)));
  const next = structuredClone(config);
  for (const fix of applied) {
    const paper = wanted.get(fix.key)!;
    const product = next.products.find((item) => item.id === fix.id)!;
    if (fix.kind === "size") {
      const group = resolveCustomerChoices(next, product).find((item) => item.values.some((value) => value.id === paper))!;
      product.customerChoices.find((item) => item.groupId === group.id)!.defaultValueId = paper;
      continue;
    }
    const index = product.customerChoices.findIndex((item) => item.groupId === OFFICE);
    if (fix.kind === "stiff") {
      const groupId = STIFF[fix.id];
      if (!next.choiceGroups.some((group) => group.id === groupId))
        next.choiceGroups.push(groupId === "card-paper" ? cardPaper() : heavyPaper());
      const values = next.choiceGroups.find((group) => group.id === groupId)!.values;
      product.customerChoices[index] = {
        groupId, defaultValueId: paper,
        valueOverrides: values.map((value) => value.id === paper
          ? { valueId: value.id, enabled: true, hint: SUGGESTED, priceDelta: "0" }
          : { valueId: value.id, enabled: (paperWeight(value.label) ?? 0) >= 200, hint: UNPRICED, priceDelta: "" }),
      };
    } else {
      const assignment = product.customerChoices[index];
      const change = paper === REMOVE ? { enabled: false } : { label: fix.options.find((option) => option.id === paper)!.label };
      const current = assignment.valueOverrides.find((item) => item.valueId === COATED);
      if (current) Object.assign(current, change);
      else assignment.valueOverrides.push({ valueId: COATED, enabled: true, ...change });
      if (paper === REMOVE && assignment.defaultValueId === COATED) assignment.defaultValueId = undefined;
    }
  }
  return { config: next, applied };
}
