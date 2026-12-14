import type { PublicCatalog } from "./pricing";
import type { LineInput } from "./schema";

export type QuoteFields = {
  quantity: string;
  width: string;
  height: string;
  notes: string;
};

// Only public catalog selections belong in the link. Never serialize the cart line.
export function quoteLink(line: LineInput) {
  const query = new URLSearchParams({ product: line.productId });
  if (line.packId) query.set("pack", line.packId);
  else {
    query.set("qty", String(line.quantity));
    query.set("size", line.sizeId);
    query.set("stock", line.paperId);
    query.set("sides", String(line.sides));
    for (const id of line.finishingIds) query.append("finish", id);
  }
  if (line.ink) query.set("ink", line.ink);
  if (line.turnaround) query.set("turn", line.turnaround);
  return `/quote?${query}`;
}

export function quoteFields(
  catalog: PublicCatalog,
  query: Record<string, string | string[] | undefined>,
): QuoteFields | undefined {
  const product = catalog.products.find((p) => p.id === query.product);
  if (!product) return;
  const ink = product.colors?.find((value) => value === query.ink);
  const turn = product.turnaround?.find((value) => value === query.turn);
  if ((product.colors?.length && !ink) || (product.turnaround?.length && !turn))
    return;
  const extras = [ink, turn].filter(Boolean);
  if (product.listed) {
    const pack = product.packs.find((p) => p.id === query.pack);
    if (!pack) return;
    const notes = [pack.name, ...extras].join(" · ");
    // A pack can contain many pieces. Ask for the desired quantity explicitly.
    if (notes.length <= 1000)
      return { quantity: "", width: "", height: "", notes };
    return;
  }
  const quantity = product.quantities.find((q) => String(q) === query.qty);
  const size = catalog.sizes.find(
    (s) => s.id === query.size && product.sizeIds.includes(s.id),
  );
  const paper = catalog.papers.find(
    (p) => p.id === query.stock && product.paperIds.includes(p.id),
  );
  const sides = product.sides.find((s) => String(s) === query.sides);
  const ids = [query.finish ?? []].flat();
  if (ids.length > 10) return;
  const finishes = catalog.finishing.filter(
    (f) => product.finishingIds.includes(f.id) && ids.includes(f.id),
  );
  if (!quantity || !size || !paper || !sides || finishes.length !== ids.length)
    return;
  const notes = [
    paper.name,
    sides === 2 ? "وش وضهر" : "وش واحد",
    ...finishes.map((f) => f.name),
    ...extras,
  ].join(" · ");
  // Keep every selected finish. The buyer can shorten long labels before review.
  return {
    quantity: String(quantity),
    width: String(size.width),
    height: String(size.height),
    notes,
  };
}
