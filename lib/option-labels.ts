import type { CartOptions } from "@/lib/cart";
import { getFinishingMap, getMachine, getPaper } from "@/lib/pricing/service";

export function describeCartOptions(options: CartOptions): { label: string; value: string }[] {
  const rows: { label: string; value: string }[] = [];
  if (options.paperId) {
    const paper = getPaper(options.paperId);
    rows.push({ label: "الورق", value: paper?.name || options.paperId });
  }
  if (options.machineId) {
    const machine = getMachine(options.machineId);
    rows.push({ label: "الماكينة", value: machine?.name || options.machineId });
  }
  if (options.paperSheets) rows.push({ label: "أفرخ الورق", value: String(options.paperSheets) });
  if (options.printSheets) rows.push({ label: "أفرخ الطباعة", value: String(options.printSheets) });
  if (options.sides) rows.push({ label: "الأوجه", value: String(options.sides) });
  if (options.colorsFront) rows.push({ label: "ألوان الوجه", value: String(options.colorsFront) });
  if (options.colorsBack) rows.push({ label: "ألوان الظهر", value: String(options.colorsBack) });
  if (options.variant) rows.push({ label: "الخيار", value: options.variant });

  if (options.finishing?.length) {
    const ops = getFinishingMap();
    rows.push({
      label: "التشطيب",
      value: options.finishing
        .map((selection) => {
          const name = ops[selection.opId]?.name || selection.opId;
          const repeats = selection.repeats ? ` ×${selection.repeats}` : "";
          return `${name}${repeats}`;
        })
        .join("، "),
    });
  }
  return rows;
}
