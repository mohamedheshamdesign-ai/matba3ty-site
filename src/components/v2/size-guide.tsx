import { besideOf, type BesideChoice, type BesideKind, drawPrintSize, PERSON_CM, type PrintSize } from "@/lib/size-guide";

const BOX = { width: 300, height: 140, gap: 28 };
// Room for «14.85 سم» beside the widest print.
const SIDE = 62, TOP = 26;

/** The chosen size drawn to scale beside something everyone knows. Both shapes
 * use one scale, so the drawing is a measurement and not a decoration. */
export function SizeGuide({ size, compare }: { size: PrintSize; compare?: BesideChoice }) {
  const other = besideOf(size, compare, BOX);
  const { print, lean, other: thing } = drawPrintSize(size, BOX, other);
  // The depth is written on the leaning edge, in the gap between the two.
  const gap = BOX.gap + (size.depth ? 18 : 0);
  const width = BOX.width + SIDE * 2 + (size.depth ? 18 : 0), floor = TOP + BOX.height;
  const start = (width - (print.width + lean.x + gap + thing.width)) / 2;
  const left = start + print.width + lean.x + gap;
  const top = floor - print.height;
  const numbers = size.text.match(/[\d.]+/g)!, unit = size.text.match(/\S+$/)![0];
  const [w, h, d] = numbers;
  const beside = other.kind === "person" ? `شخص طوله ${PERSON_CM} سم` : other.label;
  return (
    <figure className="size-guide">
      <svg viewBox={`0 0 ${width} ${floor + 12}`} role="img" aria-label={`مقاس ${size.text} جنب ${beside}`}>
        <line x1="8" x2={width - 8} y1={floor} y2={floor} className="size-floor" />
        {size.depth && <>
          <path className="size-print size-lid" d={`M${start} ${top} l${lean.x} ${-lean.y} h${print.width} l${-lean.x} ${lean.y} z`} />
          <path className="size-print size-flank" d={`M${start + print.width} ${top} l${lean.x} ${-lean.y} v${print.height} l${-lean.x} ${lean.y} z`} />
          <text x={start + print.width + lean.x / 2 + 8} y={floor - lean.y / 2 + 2} textAnchor="end" direction="rtl">{d} {unit}</text>
        </>}
        {size.round
          ? <circle cx={start + print.width / 2} cy={floor - print.height / 2} r={print.width / 2} className="size-print" />
          : <rect x={start} y={top} width={print.width} height={print.height} rx="2" className="size-print" />}
        <text x={start + print.width / 2 + lean.x / 2} y={top - lean.y - 9} textAnchor="middle">{w} {unit}</text>
        {!size.round && <text x={start - 9} y={floor - print.height / 2 + 5} textAnchor="start" direction="rtl">{h} {unit}</text>}
        <g className="size-other" transform={`translate(${left} ${floor - thing.height})`}>
          <Thing kind={other.kind} width={thing.width} height={thing.height} />
        </g>
      </svg>
      <figcaption>المقاس مرسوم بنسبته الحقيقية جنب {beside}{other.note && <> (<bdi dir="ltr">{other.note}</bdi> سم)</>}.</figcaption>
    </figure>
  );
}

/** Each thing fills its own width and height exactly, so the scale stays true. */
function Thing({ kind, width, height }: { kind: BesideKind; width: number; height: number }) {
  const w = (part: number) => width * part, h = (part: number) => height * part;
  switch (kind) {
    case "person": return (
      <g transform={`scale(${height / PERSON_CM})`}>
        <circle cx="24" cy="11.5" r="11.5" />
        <rect x="2" y="27" width="44" height="18" rx="9" />
        <rect x="2" y="27" width="9" height="62" rx="4.5" />
        <rect x="37" y="27" width="9" height="62" rx="4.5" />
        <rect x="13.5" y="27" width="21" height="74" rx="5" />
        <rect x="13.5" y="88" width="9.75" height="82" rx="4.5" />
        <rect x="24.75" y="88" width="9.75" height="82" rx="4.5" />
      </g>);
    case "card": return <><rect width={width} height={height} rx={w(0.037)} /><rect y={h(0.16)} width={width} height={h(0.2)} className="size-stripe" /></>;
    case "coin": return <><circle cx={w(0.5)} cy={h(0.5)} r={w(0.5)} /><circle cx={w(0.5)} cy={h(0.5)} r={w(0.34)} className="size-stripe" /></>;
    case "phone": return <><rect width={width} height={height} rx={w(0.14)} className="size-stripe" /><rect x={w(0.06)} y={h(0.03)} width={w(0.88)} height={h(0.94)} rx={w(0.1)} /><rect x={w(0.36)} y={h(0.055)} width={w(0.28)} height={h(0.022)} rx={h(0.011)} className="size-stripe" /></>;
    case "pen": return <><path d={`M0 ${h(0.06)} q0 ${-h(0.06)} ${w(0.5)} ${-h(0.06)} t${w(0.5)} ${h(0.06)} V${h(0.86)} L${w(0.5)} ${height} L0 ${h(0.86)} z`} /><rect y={h(0.3)} width={width} height={h(0.03)} className="size-stripe" /></>;
    case "a4": return <><rect width={width} height={height} rx="1.5" />{[0.14, 0.24, 0.34, 0.44, 0.54].map((y, index) => <rect key={y} x={w(0.14)} y={h(y)} width={w(index === 4 ? 0.4 : 0.72)} height={h(0.03)} className="size-stripe" />)}</>;
    case "door": return <><rect width={width} height={height} rx="1" /><rect x={w(0.16)} y={h(0.08)} width={w(0.68)} height={h(0.36)} className="size-stripe" opacity=".45" /><rect x={w(0.16)} y={h(0.56)} width={w(0.68)} height={h(0.36)} className="size-stripe" opacity=".45" /><circle cx={w(0.9)} cy={h(0.5)} r={w(0.05)} className="size-stripe" /></>;
    case "car": return (
      <g transform={`scale(${width / 440} ${height / 146})`}>
        <path d="M8 118 Q0 84 20 76 L92 62 L138 14 Q148 0 168 0 H264 Q282 0 294 12 L342 60 L414 74 Q440 80 438 118 Z" />
        <path d="M112 62 L150 20 Q156 13 166 13 H204 V62 Z M216 62 V13 H260 Q272 13 280 21 L320 62 Z" className="size-stripe" />
        {[92, 344].map((x) => <g key={x}><circle cx={x} cy="114" r="32" className="size-stripe" /><circle cx={x} cy="114" r="14" /></g>)}
      </g>);
    default: return <><rect width={width} height={height} rx="2" /><rect x={w(0.08)} y={h(0.08)} width={w(0.84)} height={h(0.84)} rx="1" className="size-dash" /></>;
  }
}
