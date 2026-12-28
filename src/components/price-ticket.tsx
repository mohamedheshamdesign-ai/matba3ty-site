"use client";

// The price card, the sheet drawing and the quantity table. The product page
// and the price calculator show the same three, from the same engine the
// customer price comes from. Colours here only name a cost; every colour has
// its word and its number beside it.
import { egp } from "@/lib/client";
import { sheetLayout, withMachine, type AutoPriceBreakdown } from "@/lib/auto-pricing";
import type { AutoPricing, ShopConfig } from "@/lib/schema";

type Machine = ShopConfig["machines"][number];
type Part = { key: string; name: string; amount: number };

export function costParts(result: AutoPriceBreakdown, total: number): Part[] {
  const known = result.cost + result.tax;
  return [
    { key: "paper", name: "الورق", amount: result.paperCost },
    { key: "plates", name: "الزنكات", amount: result.platesCost },
    { key: "print", name: "الطباعة", amount: result.printCost - result.platesCost },
    { key: "finish", name: "التشطيب", amount: result.finishingCost },
    { key: "overhead", name: "مصاريف عامة", amount: result.overhead },
    { key: "tax", name: "الضريبة", amount: result.tax },
    { key: "profit", name: "ربحك", amount: total - known },
  ].filter((part) => part.amount > 0.004);
}

export function PriceTicket({ result, total, quantity, title = "بطاقة السعر" }: {
  result: AutoPriceBreakdown; total: number; quantity: number; title?: string;
}) {
  const parts = costParts(result, total);
  const profit = total - result.cost - result.tax;
  return (
    <section className="ticket" aria-label={title}>
      <div className="ticket-price" aria-live="polite">
        <span>{title} لـ{quantity.toLocaleString("en-US")} قطعة</span>
        <strong><bdi>{egp(total)}</bdi></strong>
        <small>القطعة بـ <bdi>{egp((total / quantity).toFixed(2))}</bdi></small>
      </div>
      <div className="ticket-bar" aria-hidden>
        {parts.map((part) => <span key={part.key} data-part={part.key} style={{ flexGrow: part.amount }} />)}
      </div>
      <dl className="ticket-parts">
        {parts.map((part) => (
          <div key={part.key} data-part={part.key}>
            <dt>{part.name}</dt>
            <dd><bdi>{egp(part.amount.toFixed(2))}</bdi><small>{Math.round((part.amount / total) * 100)}٪</small></dd>
          </div>
        ))}
      </dl>
      <p className="ticket-note">
        {profit > 0
          ? <>من كل 100 جنيه بياخدها، ليك <strong>{Math.round((profit / total) * 100)} جنيه</strong> قبل الشحن. ده مش صافي ربح.</>
          : <strong className="ticket-loss">السعر ده مش مغطي التكلفة. زوّد نسبة الربح أو الحد الأدنى.</strong>}
      </p>
    </section>
  );
}

/** The real imposition the price is built on, drawn to scale. */
export function SheetDrawing({ auto: settings, machine }: { auto: AutoPricing; machine?: Machine }) {
  const auto = withMachine(settings, machine);
  const { area, pieces, usedPct } = sheetLayout(auto);
  const cm = (mm: number) => Math.round(mm) / 10;
  // The long side lies flat so the drawing stays short on every screen.
  const flat = auto.sheetH > auto.sheetW;
  const [w, h] = flat ? [auto.sheetH, auto.sheetW] : [auto.sheetW, auto.sheetH];
  const place = (box: { x: number; y: number; w: number; h: number }) =>
    flat ? { x: box.y, y: box.x, width: box.h, height: box.w } : { x: box.x, y: box.y, width: box.w, height: box.h };
  const line = Math.max(w, h) / 320;
  return (
    <figure className="sheet-drawing">
      <svg viewBox={`${-line} ${-line} ${w + line * 2} ${h + line * 2}`} role="img"
        aria-label={`${pieces.length} قطعة ${cm(auto.itemW)} في ${cm(auto.itemH)} سم على فرخ ${cm(auto.sheetW)} في ${cm(auto.sheetH)} سم`}>
        <rect className="sheet-paper" width={w} height={h} strokeWidth={line} />
        <rect className="sheet-area" {...place(area)} strokeWidth={line} strokeDasharray={`${line * 5} ${line * 4}`} />
        {pieces.map((piece, index) => (
          <g key={index} data-turned={piece.turned || undefined}>
            <rect className="sheet-bleed" {...place(piece)} />
            <rect className="sheet-piece" strokeWidth={line} {...place({
              x: piece.x + auto.bleed, y: piece.y + auto.bleed, w: piece.w - 2 * auto.bleed, h: piece.h - 2 * auto.bleed,
            })} />
          </g>
        ))}
      </svg>
      <figcaption>
        {pieces.length
          ? <><strong>{pieces.length} قطعة في الفرخ</strong> مقاس <bdi dir="ltr">{cm(auto.sheetW)}×{cm(auto.sheetH)}</bdi> سم، ومستغلين {usedPct}٪ منه.</>
          : <strong>المقاس ده أكبر من الفرخ.</strong>}
      </figcaption>
    </figure>
  );
}

export type QuantityRow = { quantity: number; cost: number; total: number | null };
/** The same job at other quantities, so the customer can be offered a better deal. */
export function QuantityTable({ rows, current, onPick }: {
  rows: QuantityRow[]; current: number; onPick?: (quantity: number) => void;
}) {
  const best = Math.min(...rows.flatMap((row) => row.total ? [row.total / row.quantity] : []));
  return (
    <div className="admin-table-wrap">
      <table className="admin-table quantity-table">
        <thead><tr><th>الكمية</th><th>السعر</th><th>القطعة</th><th>ربحك</th></tr></thead>
        <tbody>{rows.map(({ quantity, cost, total }) => (
          <tr key={quantity} aria-current={quantity === current || undefined}>
            <td data-label="الكمية">{onPick
              ? <button type="button" className="cell-link" aria-label={`احسب ${quantity} قطعة`} onClick={() => onPick(quantity)}>{quantity.toLocaleString("en-US")}</button>
              : quantity.toLocaleString("en-US")}</td>
            {total === null ? <td data-label="السعر" colSpan={3}>محتاج مراجعة</td> : <>
              <td data-label="السعر"><strong><bdi>{egp(total)}</bdi></strong></td>
              <td data-label="القطعة"><span className="unit-price" data-best={total / quantity === best || undefined}><bdi>{egp((total / quantity).toFixed(2))}</bdi></span></td>
              <td data-label="ربحك"><bdi>{egp((total - cost).toFixed(0))}</bdi></td>
            </>}
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}
