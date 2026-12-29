import { CARD_CM, drawPrintSize, PERSON_CM, type PrintSize } from "@/lib/size-guide";

const BOX = { width: 300, height: 140, gap: 28 };
const SIDE = 46, TOP = 26;

/** The chosen size drawn to scale beside something everyone knows. Both shapes
 * use one scale, so the drawing is a measurement and not a decoration. */
export function SizeGuide({ size }: { size: PrintSize }) {
  const { print, other } = drawPrintSize(size, BOX);
  const width = BOX.width + SIDE * 2, floor = TOP + BOX.height;
  const start = (width - (print.width + BOX.gap + other.width)) / 2;
  const left = start + print.width + BOX.gap;
  const [w, h, unit] = size.text.match(/[\d.]+|\S+$/g)!;
  const beside = size.beside === "person" ? `شخص طوله ${PERSON_CM} سم` : "كارت البنك";
  return (
    <figure className="size-guide">
      <svg viewBox={`0 0 ${width} ${floor + 12}`} role="img" aria-label={`مقاس ${size.text} جنب ${beside}`}>
        <line x1="8" x2={width - 8} y1={floor} y2={floor} className="size-floor" />
        <rect x={start} y={floor - print.height} width={print.width} height={print.height} rx="2" className="size-print" />
        <text x={start + print.width / 2} y={floor - print.height - 9} textAnchor="middle">{w} {unit}</text>
        <text x={start - 9} y={floor - print.height / 2 + 5} textAnchor="start" direction="rtl">{h} {unit}</text>
        {size.beside === "person"
          ? <g className="size-other" transform={`translate(${left} ${floor - other.height}) scale(${other.height / PERSON_CM})`}>
              <circle cx="24" cy="11.5" r="11.5" />
              <rect x="2" y="27" width="44" height="18" rx="9" />
              <rect x="2" y="27" width="9" height="62" rx="4.5" />
              <rect x="37" y="27" width="9" height="62" rx="4.5" />
              <rect x="13.5" y="27" width="21" height="74" rx="5" />
              <rect x="13.5" y="88" width="9.75" height="82" rx="4.5" />
              <rect x="24.75" y="88" width="9.75" height="82" rx="4.5" />
            </g>
          : <g className="size-other" transform={`translate(${left} ${floor - other.height})`}>
              <rect width={other.width} height={other.height} rx={other.width * 0.037} />
              <rect y={other.height * 0.16} width={other.width} height={other.height * 0.2} className="size-stripe" />
            </g>}
      </svg>
      <figcaption>المقاس مرسوم بنسبته الحقيقية جنب {beside}{size.beside === "card" && <> (<bdi dir="ltr">{CARD_CM.width} × {CARD_CM.height}</bdi> سم)</>}.</figcaption>
    </figure>
  );
}
