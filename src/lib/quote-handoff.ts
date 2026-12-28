import type { PublicCatalog } from "./pricing";
import type { LineInput } from "./schema";
import type { SelectedCustomerChoice } from "./customer-choices";

export type QuoteFields = {
  quantity: string;
  width: string;
  height: string;
  notes: string;
  selectedChoices: SelectedCustomerChoice[];
};

// Only public catalog selections belong in the link. Never serialize the cart line.
export function quoteLink(line: LineInput) {
  const query = new URLSearchParams({ product: line.productId });
  if (line.packId) query.set("pack", line.packId);
  else {
    query.set("qty", String(line.quantity));
    // "pack" marks products without technical specs of their own.
    if (line.sizeId !== "pack") {
      query.set("size", line.sizeId);
      query.set("stock", line.paperId);
      query.set("sides", String(line.sides));
    }
    for (const id of line.finishingIds) query.append("finish", id);
  }
  for (const choice of line.selectedChoices ?? [])
    query.append("choice", `${choice.groupId}:${choice.valueId}`);
  if (line.ink) query.set("ink", line.ink);
  if (line.turnaround) query.set("turn", line.turnaround);
  return `/quote?${query}`;
}

export function quoteFields(
  catalog: PublicCatalog,
  query: Record<string, string | string[] | undefined>,
): QuoteFields | undefined {
  const product =
    catalog.products.find((p) => p.id === query.product) ??
    catalog.inquiries.find((p) => p.id === query.product);
  if (!product) return;
  const ink = product.colors?.find((value) => value === query.ink);
  const turn = product.turnaround?.find((value) => value === query.turn);
  if ((product.colors?.length && !ink) || (product.turnaround?.length && !turn))
    return;
  const extras = [ink, turn].filter(Boolean);

  // Customer choices travel as repeated choice=group:value and must match
  // the product's assigned groups exactly: one known value per group, no
  // extras or duplicates. The summary leads the notes in customer language.
  const groups = product.customerChoices ?? [];
  const rawChoices = [query.choice ?? []].flat();
  if (rawChoices.length > 12) return;
  const picks = new Map<string, string>();
  for (const raw of rawChoices) {
    const [groupId, valueId, ...rest] = String(raw).split(":");
    if (!groupId || !valueId || rest.length || picks.has(groupId)) return;
    picks.set(groupId, valueId);
  }
  if (picks.size !== groups.length) return;
  const selectedChoices: SelectedCustomerChoice[] = [];
  const summaryParts: string[] = [];
  let choiceQuantity: number | undefined;
  for (const group of groups) {
    const value = group.values.find((item) => item.id === picks.get(group.id));
    if (!value) return;
    selectedChoices.push({ groupId: group.id, valueId: value.id });
    summaryParts.push(`${group.name}: ${value.label}`);
    if ("quantity" in value && value.quantity) choiceQuantity = value.quantity;
  }
  const summary = summaryParts.join(" · ");

  const inDirectCatalog = catalog.products.some((p) => p.id === product.id);
  if (!inDirectCatalog || product.saleMode === "quote") {
    // Inquiry / quote-mode product: browsable with its choices, priced by
    // quote. A pack name may ride along; quantity comes from the choice.
    const pack = product.packs?.find((p) => p.id === query.pack);
    if (query.pack && !pack) return;
    const notes = [summary, pack?.name, ...extras].filter(Boolean).join(" · ");
    if (notes.length > 1000) return;
    return {
      quantity: choiceQuantity ? String(choiceQuantity) : "",
      width: "",
      height: "",
      notes,
      selectedChoices,
    };
  }
  const direct = catalog.products.find((p) => p.id === product.id)!;
  if (direct.listed) {
    const pack = direct.packs.find((p) => p.id === query.pack);
    if (!pack) return;
    const notes = [summary, pack.name, ...extras].filter(Boolean).join(" · ");
    // A pack can contain many pieces. Ask for the desired quantity explicitly,
    // unless a quantity choice already answered it.
    if (notes.length <= 1000)
      return {
        quantity: choiceQuantity ? String(choiceQuantity) : "",
        width: "",
        height: "",
        notes,
        selectedChoices,
      };
    return;
  }
  const quantity =
    direct.quantities.find((q) => String(q) === query.qty) ??
    (choiceQuantity && String(choiceQuantity) === query.qty
      ? choiceQuantity
      : undefined);
  const size = catalog.sizes.find(
    (s) => s.id === query.size && direct.sizeIds.includes(s.id),
  );
  const paper = catalog.papers.find(
    (p) => p.id === query.stock && direct.paperIds.includes(p.id),
  );
  const sides = direct.sides.find((s) => String(s) === query.sides);
  const ids = [query.finish ?? []].flat();
  if (ids.length > 10) return;
  const finishes = catalog.finishing.filter(
    (f) => direct.finishingIds.includes(f.id) && ids.includes(f.id),
  );
  if (new Set(ids).size !== ids.length) return;
  // With customer choices selected, the mapping behind them may point at
  // paper/finishing outside the public lists; the validated choice summary
  // already carries the selection, so those raw params become best-effort.
  if (
    !quantity ||
    !size ||
    (!selectedChoices.length &&
      (!paper || !sides || finishes.length !== ids.length))
  )
    return;
  const notes = [
    summary,
    paper?.name,
    sides ? (sides === 2 ? "وش وضهر" : "وش واحد") : "",
    ...finishes.map((f) => f.name),
    ...extras,
  ]
    .filter(Boolean)
    .join(" · ");
  // Keep every selected finish. The buyer can shorten long labels before review.
  return {
    quantity: String(choiceQuantity ?? quantity),
    width: String(size.width),
    height: String(size.height),
    notes,
    selectedChoices,
  };
}
