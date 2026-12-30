// Ready sets for a new café, clinic or brand. A set is only a shortcut: every
// item keeps its own approved starting price and the total is their sum. One
// item without an approved price hides the whole set.
import { choiceLabels, firstLine, resolvedChoices, type ChoiceLine } from "@/components/options";
import { anchorBase } from "./approved-prices";
import { combinationPriceFor } from "./combination-price";
import { startingPriceInfo } from "./discovery";
import { addMoney } from "./money";
import { sizeOption } from "./size-text";
import type { PublicCatalog } from "./pricing";

const BUNDLES: Record<string, { name: string; items: string[] }> = {
  restaurants: { name: "باقة الكافيه", items: ["printing-menus", "printing-stickers", "thank-you"] },
  medical: { name: "باقة العيادة", items: ["business-cards", "appointment", "printing-prescriptions"] },
  companies: { name: "باقة البراند الجديد", items: ["business-cards", "printing-letterheads", "printing-stickers"] },
};

export interface BundleItem { id: string; slug: string; name: string; categoryId: string; options: string; price: number; line: ChoiceLine }
export interface Bundle { name: string; items: BundleItem[]; total: number }

export function bundleFor(catalog: PublicCatalog, sector: string | undefined): Bundle | undefined {
  const bundle = sector && Object.hasOwn(BUNDLES, sector) ? BUNDLES[sector] : undefined;
  if (!bundle || !catalog.cartOpen) return undefined;
  const all = [...catalog.products, ...catalog.inquiries];
  const items = bundle.items.flatMap((id): BundleItem[] => {
    const product = all.find((item) => item.id === id);
    if (!product || product.saleMode === "quote" || !(product.priceApproved || anchorBase(product))) return [];
    const line = firstLine(product), groups = resolvedChoices(product);
    const price = combinationPriceFor(product, line.selectedChoices ?? []);
    // The approval speaks for the starting price only, so the set uses that line.
    if (!price || price !== startingPriceInfo(product)?.price) return [];
    return [{
      id, slug: product.slug, name: product.name, categoryId: product.categoryId, price, line,
      options: [sizeOption(product), ...choiceLabels(groups, line.selectedChoices)].filter(Boolean).join(" · "),
    }];
  });
  if (items.length !== bundle.items.length) return undefined;
  return { name: bundle.name, items, total: Number(addMoney(...items.map((item) => item.price)) ?? 0) };
}
