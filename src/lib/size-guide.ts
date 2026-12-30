// The size of a print, read from the text the customer already sees, so the
// drawing can never say another size than the choice. No numbers, no drawing.

export interface PrintSize {
  /** In centimetres, as written: width first. */
  width: number;
  height: number;
  /** The same words the choice uses, such as «3 × 1 متر». */
  text: string;
  /** What stands beside it for scale: a person 170 cm tall, or a bank card. */
  beside: "person" | "card";
}

export const PERSON_CM = 170;
/** ISO/IEC 7810 ID-1, the size of every bank card. */
export const CARD_CM = { width: 8.56, height: 5.4 };

const NUMBER = "(\\d+(?:\\.\\d+)?)";
const PATTERN = new RegExp(`${NUMBER}\\s*[×xX*]\\s*${NUMBER}\\s*(متر|سم|مم)`);
const CM = { "متر": 100, "سم": 1, "مم": 0.1 } as const;

export function readPrintSize(text?: string): PrintSize | null {
  const found = text?.replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) & 15)).match(PATTERN);
  if (!found) return null;
  const unit = found[3] as keyof typeof CM;
  const [width, height] = [found[1], found[2]].map((value) => Number(value) * CM[unit]);
  if (!(width > 0 && height > 0)) return null;
  return {
    width, height, text: `${found[1]} × ${found[2]} ${unit}`,
    beside: Math.max(width, height) >= 60 ? "person" : "card",
  };
}

/** The choice whose size a price names: «للوحدة 80×200 سم». */
export function choiceOfSize(values: readonly { id: string; label: string }[], unit?: string): string | undefined {
  const size = readPrintSize(unit);
  return size ? values.find((value) => {
    const own = readPrintSize(value.label);
    return own && Math.abs(own.width - size.width) < 0.1 && Math.abs(own.height - size.height) < 0.1;
  })?.id : undefined;
}

/** Both shapes at one scale inside a box, standing on the same floor. */
export function drawPrintSize(size: PrintSize, box = { width: 300, height: 150, gap: 28 }) {
  const other = size.beside === "person" ? { width: PERSON_CM * 0.28, height: PERSON_CM } : CARD_CM;
  const scale = Math.min(
    (box.width - box.gap) / (size.width + other.width),
    box.height / Math.max(size.height, other.height),
  );
  return {
    scale,
    print: { width: size.width * scale, height: size.height * scale },
    other: { width: other.width * scale, height: other.height * scale },
  };
}
