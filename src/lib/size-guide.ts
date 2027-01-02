// The size of a print, read from the text the customer already sees, so the
// drawing can never say another size than the choice. No size, no drawing.

export type BesideKind = "person" | "card" | "coin" | "phone" | "pen" | "a4" | "door" | "car" | "custom";
/** What the owner picked to stand beside a product's sizes. */
export interface BesideChoice { kind: BesideKind; name?: string; size?: string }

export interface PrintSize {
  /** In centimetres, as written: width first. */
  width: number;
  height: number;
  /** A box or a bag has a third side. */
  depth?: number;
  round?: true;
  /** «3 × 1 متر»: the numbers of the choice, in its own unit. */
  text: string;
  /** What stands beside it when nobody picked something else. */
  beside: "person" | "card";
}

export const PERSON_CM = 170;
/** ISO/IEC 7810 ID-1, the size of every bank card. */
export const CARD_CM = { width: 8.56, height: 5.4 };

interface Beside { kind: BesideKind; label: string; width: number; height: number; note?: string }
/** Common things and their usual size. Anything else is written by the owner. */
export const BESIDES: Record<Exclude<BesideKind, "custom">, Omit<Beside, "kind">> = {
  card: { label: "كارت البنك", ...CARD_CM, note: `${CARD_CM.width} × ${CARD_CM.height}` },
  coin: { label: "جنيه معدن", width: 2.5, height: 2.5, note: "2.5 × 2.5" },
  pen: { label: "قلم", width: 1, height: 14 },
  phone: { label: "موبايل", width: 7.2, height: 15 },
  a4: { label: "ورقة A4", width: 21, height: 29.7, note: "21 × 29.7" },
  person: { label: "شخص", width: PERSON_CM * 0.28, height: PERSON_CM },
  door: { label: "باب أوضة", width: 90, height: 210 },
  car: { label: "عربية ملاكي", width: 440, height: 146 },
};

const UNITS: [cm: number, name: string, words: string][] = [
  [0.1, "مم", "ملليمترات|ملليمتر|مليمتر|مللي|ملي|مم|mm"],
  [2.54, "بوصة", "بوصات|بوصه|بوصة|انشات|انش|إنش|inches|inch|in|\"|″"],
  [1, "سم", "سنتيمترات|سنتيمتر|سنتيمات|سنتي|سم|cm"],
  [100, "متر", "امتار|أمتار|متر|م|meters|meter|m"],
];
const N = "(\\d+(?:\\.\\d+)?)";
const U = `(?:\\s*(${UNITS.map(([, , words]) => words).join("|")})(?![\\p{L}]))?`;
const X = "\\s*(?:[×xX*✕✖]|في|by)\\s*";
const SIDE = "(?:بال)?(?:ال)?(?:عرض|طول|ارتفاع|عمق|جنب)?\\s*:?\\s*";
const SIDES = new RegExp(`${N}${U}${X}${SIDE}${N}${U}(?:${X}${SIDE}${N}${U})?`, "iu");
const NAMED = new RegExp(`عرض\\s*:?\\s*${N}${U}.{0,8}?(?:طول|ارتفاع)\\s*:?\\s*${N}${U}`, "iu");
const TALL_FIRST = new RegExp(`(?:طول|ارتفاع)\\s*:?\\s*${N}${U}.{0,8}?عرض\\s*:?\\s*${N}${U}`, "iu");
const ACROSS = new RegExp(`(?:قطر\\S*|دا[ئي]ر\\S*|مدور\\S*)\\s*:?\\s*${N}${U}|${N}${U}\\s*(?:قطر|دا[ئي]ر\\S*|مدور\\S*)`, "iu");
const SQUARE = new RegExp(`مربع\\S*\\s*:?\\s*${N}${U}|${N}${U}\\s*مربع`, "iu");

/** ISO 216 and the envelope sizes, upright, for a name with no numbers. */
const PAPERS: Record<string, [number, number]> = {
  A0: [84.1, 118.9], A1: [59.4, 84.1], A2: [42, 59.4], A3: [29.7, 42], A4: [21, 29.7], A5: [14.8, 21], A6: [10.5, 14.8], A7: [7.4, 10.5],
  B3: [35.3, 50], B4: [25, 35.3], B5: [17.6, 25], B6: [12.5, 17.6],
  C4: [22.9, 32.4], C5: [16.2, 22.9], C6: [11.4, 16.2], DL: [11, 22],
};
const PART: Record<string, number> = { "نص": 2, "نصف": 2, "تلت": 3, "ثلث": 3, "ربع": 4 };

const clean = (text: string) => text
  .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069ـ]/g, "")
  .replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 15))
  .replace(/(\d)[٫،,](?=\d{1,2}(?!\d))/g, "$1.");
const unitOf = (word?: string) => word ? UNITS.find(([, , words]) => words.split("|").includes(word.toLowerCase())) : undefined;
const round2 = (value: number) => Math.round(value * 100) / 100;
/** The unit a text names beside a number, such as «سم». */
const namedUnit = (text: string) => unitOf(clean(text).match(new RegExp(`${N}${U.replace(/\?$/, "")}`, "iu"))?.[2])?.[1];

interface Reading {
  /** The text is known to be a size, so «5 × 7», «A5» and «قطر 5 سم» count too. */
  isSize?: boolean;
  /** For numbers with no unit. Centimetres when nothing says otherwise. */
  unit?: string;
  /** On a bag the last side is the gusset, on a box it is the height. */
  bag?: boolean;
}

export function readPrintSize(text?: string, { isSize, unit, bag }: Reading = {}): PrintSize | null {
  if (!text) return null;
  const source = clean(text);
  let sides: [number: string, unit?: string][] | undefined;
  let found = source.match(NAMED);
  if (found) sides = [[found[1], found[2]], [found[3], found[4]]];
  else if ((found = source.match(TALL_FIRST))) sides = [[found[3], found[4]], [found[1], found[2]]];
  else if ((found = source.match(SIDES))) sides = [[found[1], found[2]], [found[3], found[4]], ...(found[5] ? [[found[5], found[6]] as [string, string?]] : [])];
  else if (isSize && (found = source.match(ACROSS) ?? source.match(SQUARE))) {
    const one: [string, string?] = [found[1] ?? found[3], found[2] ?? found[4]];
    sides = [one, one];
  }
  if (!sides) return isSize ? namedPaper(source) : null;

  const last = [...sides].reverse().find(([, word]) => word)?.[1];
  if (!last && !isSize) return null;
  const fallback = unitOf(last) ?? UNITS.find(([, name]) => name === unit) ?? UNITS[2];
  const units = sides.map(([, word]) => unitOf(word) ?? fallback);
  const cm = sides.map(([number], index) => round2(Number(number) * units[index][0]));
  if (!cm.every((value) => value > 0)) return null;
  // Sides in two units read as one: «1 متر × 50 سم» is 100 × 50 سم.
  const same = units.every((item) => item === units[0]);
  const shown = same ? sides.map(([number]) => number) : cm.map(String);
  // A bag is as tall as the longer of its last two sides.
  if (cm.length > 2 && !(bag && cm[1] > cm[2])) for (const list of [cm, shown] as unknown[][]) [list[1], list[2]] = [list[2], list[1]];
  const [width, height, depth] = cm;
  const round = isSize && width === height && !depth && /قطر|دا[ئي]ر|مدور/.test(source) && !/حواف|أركان|اركان|زوايا/.test(source);
  return {
    width, height, ...(depth ? { depth } : {}), ...(round ? { round } : {}),
    text: `${shown.join(" × ")} ${same ? units[0][1] : "سم"}`,
    beside: Math.max(...cm) >= 60 ? "person" : "card",
  };
}

function namedPaper(source: string): PrintSize | null {
  const found = source.match(/(?:(نصف|نص|تلت|ثلث|ربع)\s*(?:ال)?)?(?<![\p{L}\d])([ABC][0-7]|DL)(?![\p{L}\d])/iu);
  let [width, height] = PAPERS[found?.[2].toUpperCase() ?? ""] ?? [];
  if (!found || !width) return null;
  const part = PART[found[1]];
  if (part === 4) [width, height] = [width / 2, height / 2];
  else if (part) [width, height] = [height / part, width];
  if (/بالعرض|عرضي|أفقي|افقي/.test(source)) [width, height] = [height, width];
  [width, height] = [round2(width), round2(height)];
  return { width, height, text: `${width} × ${height} سم`, beside: Math.max(width, height) >= 60 ? "person" : "card" };
}

/** Groups whose values are sizes. */
export const isSizeGroup = (name: string) => /مقاس|قياس|[أا]بعاد|حجم/.test(name);

/** How to read one size among its group, for one product: a bare «3 × 2» means
 * what its neighbours say, and metres on a banner. */
export function sizeReader(labels: readonly string[], productSlug = "") {
  const unit = labels.flatMap((label) => namedUnit(label) ?? [])[0];
  const hanging = /banner|flex|flag|canvas|wall|see-?through|vinyl/.test(productSlug);
  const options = { isSize: true, bag: /bag/.test(productSlug) };
  return (label?: string) => {
    const size = readPrintSize(label, { ...options, unit });
    return !unit && hanging && size && /^[\d.]+ × [\d.]+ سم$/.test(size.text) && Math.max(size.width, size.height) <= 12 && !namedUnit(label!)
      ? readPrintSize(label, { ...options, unit: "متر" }) : size;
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

/** The owner's own thing, when its name and size are both readable. */
export function customBeside(choice?: BesideChoice): Beside | null {
  const size = choice?.kind === "custom" && choice.name?.trim() ? readPrintSize(choice.size, { isSize: true }) : null;
  return size ? { kind: "custom", label: choice!.name!.trim(), width: size.width, height: size.height, note: `${size.width} × ${size.height}` } : null;
}

const BOX = { width: 300, height: 150, gap: 28 };
/** Both shapes at one scale inside a box, standing on the same floor. */
export function drawPrintSize(size: PrintSize, box = BOX, other: { width: number; height: number } = BESIDES[size.beside]) {
  // The third side leans back to the right, as boxes are usually drawn.
  const lean = { x: (size.depth ?? 0) * 0.42, y: (size.depth ?? 0) * 0.28 };
  const scale = Math.min(
    (box.width - box.gap) / (size.width + lean.x + other.width),
    box.height / Math.max(size.height + lean.y, other.height),
  );
  return {
    scale,
    print: { width: size.width * scale, height: size.height * scale },
    lean: { x: lean.x * scale, y: lean.y * scale },
    other: { width: other.width * scale, height: other.height * scale },
  };
}

/** What stands beside this size: the owner's pick, or the usual one when that
 * would leave either of them too small to see. */
export function besideOf(size: PrintSize, choice?: BesideChoice, box = BOX): Beside {
  const usual: Beside = { kind: size.beside, ...BESIDES[size.beside] };
  const picked = !choice ? null : choice.kind === "custom" ? customBeside(choice) : { kind: choice.kind, ...BESIDES[choice.kind] };
  if (!picked) return usual;
  const { print, other } = drawPrintSize(size, box, picked);
  const seen = (shape: { width: number; height: number }) => Math.max(shape.width, shape.height) >= 9;
  return seen(print) && seen(other) ? picked : usual;
}
