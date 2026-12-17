import type { LineInput } from "@/lib/schema";
import type { PublicCatalog } from "@/lib/pricing";

type Product = Pick<PublicCatalog["products"][number], "id" | "listed" | "packs" | "sizeIds" | "paperIds" | "sides" | "quantities" | "colors" | "turnaround">;
export function firstLine(product: Product): LineInput {
  return {
    productId: product.id,
    sizeId: product.listed ? "pack" : product.sizeIds[0],
    paperId: product.listed ? "pack" : product.paperIds[0],
    sides: product.listed ? 1 : product.sides[0],
    quantity: product.listed ? 1 : product.quantities[0],
    finishingIds: [],
    packId: product.listed ? product.packs[0]?.id : undefined,
    ink: product.colors?.[0],
    turnaround: product.turnaround?.[0],
  };
}
export function Options({
  product,
  line,
  change,
}: {
  product: Product;
  line: LineInput;
  change: (line: LineInput) => void;
}) {
  return (
    <>
      {product.listed && (
        <label className="field">
          الباقة والمواصفات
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
      {(
        [
          ["ink", "ألوان الطباعة", product.colors],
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
