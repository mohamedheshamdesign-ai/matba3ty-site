// The customer choices the owner wrote by hand for the products that stay in
// the shop (31 December 2026), waiting for approval: the dashboard lists what
// each product asks today and what it will ask, and nothing changes before
// someone ticks it. Every group and value can be edited afterwards.
//
// No price moves with a choice. What the customer sees first keeps today's
// price, and a value nobody priced is confirmed on WhatsApp. The one exception
// is the owner's own price file: its tables replace a product's prices, and
// the list shows old and new side by side first.
import { resolveCustomerChoices, type CustomerChoiceGroup } from "./customer-choices";
import { autoCombinationPrices } from "./auto-pricing";
import { cheapestCombination } from "./combination-price";
import { shownStart } from "./price-approval";
import type { ShopConfig } from "./schema";
import type { PriceSheet } from "./price-sheet";

type Product = ShopConfig["products"][number];
type Assignment = Product["customerChoices"][number];
type Value = CustomerChoiceGroup["values"][number];

const value = (id: string, label: string, more: Partial<Value> = {}): Value =>
  ({ id, label, hint: "", priceDelta: "", paperId: "", finishingIds: [], ...more });
const group = (id: string, name: string, values: Value[], staffName?: string): CustomerChoiceGroup =>
  ({ id, name, ...(staffName ? { staffName } : {}), description: "", active: true, defaultValueId: values[0].id, values });
const asYouLike = (hint: string) => value("other-size", "مقاس تاني", { hint });
const amounts = (prefix: string, list: number[], unit = "") =>
  list.map((quantity) => value(`${prefix}-${quantity}`, `${quantity}${unit}`, { quantity, priceDelta: "0" }));
const coated = (list: number[]) => list.map((gsm) => value(`coated-${gsm}`, `كوشيه ${gsm} جرام`));
const plain = (list: number[]) => list.map((gsm) => value(`plain-${gsm}`, `طبع ${gsm} جرام`));

/** Groups the shop does not have yet. A group the owner already has under the
 * same id is used as it is. */
export const newChoiceGroups = (): CustomerChoiceGroup[] => [
  group("print-paper", "نوع الورق", [
    ...plain([80, 100]), ...coated([90, 115, 130, 150, 170, 200, 250, 300]),
    ...[145, 180, 250].map((gsm) => value(`duplex-${gsm}`, `دوبلكس ${gsm}`)),
  ], "طبع وكوشيه بالوزن"),
  group("cover-paper", "ورق الغلاف", coated([200, 250, 300])),
  group("print-size", "المقاس", [
    value("a6", "A6 (15 × 10 سم)"), value("a5", "A5 (20 × 15 سم)"), value("a4", "A4 (30 × 20 سم)"),
    value("b6", "B6 (17 × 12 سم)"), value("b5", "B5 (24 × 17 سم)"), value("b4", "B4 (34 × 24 سم)"),
  ], "مقاسات الورق"),
  group("flyer-size", "المقاس", [
    value("a6-plus", "A6 (16 × 11 سم)"), value("a5-plus", "A5 (22 × 16 سم)"), value("a4-plus", "A4 (32 × 22 سم)"),
    value("b5", "B5 (24 × 17 سم)"), value("b4", "B4 (34 × 24 سم)"),
  ], "فلاير وبروشور"),
  group("envelope-size", "المقاس", [
    value("dl", "ظرف تحاليل (22 × 11 سم)"), value("c5", "C5 (23 × 16 سم)"), value("c4", "C4 (33 × 22 سم)"),
  ], "أظرف"),
  group("sticker-size", "المقاس", [
    value("sticker-5", "5 × 5 سم"), value("sticker-7", "7 × 7 سم"), value("sticker-10", "10 × 10 سم"),
    asYouLike("اكتب العرض والطول في رسالة الواتساب"),
  ], "استيكر"),
  group("stamp-size", "حجم الختم", [
    value("stamp-small", "صغير"), value("stamp-medium", "وسط"), value("stamp-large", "كبير"), value("stamp-round", "دائري"),
  ]),
  group("box-size", "المقاس (طول × عرض × ارتفاع)", [
    value("box-small", "صغير"), value("box-medium", "وسط"), value("box-large", "كبير"),
    asYouLike("اكتب الطول والعرض والارتفاع في رسالة الواتساب"),
  ], "علب"),
  group("tote-size", "المقاس", [
    value("tote-small", "صغير"), value("tote-medium", "وسط"), value("tote-large", "كبير"),
  ], "حقائب قماش"),
  group("tote-print", "نوع الطباعة", [value("silk-screen", "سلك سكرين"), value("heat-transfer", "نقل حراري")], "حقائب قماش"),
  group("metre-size", "المقاس بالمتر", [
    value("size-1x1", "1 × 1 متر"), value("size-2x1", "2 × 1 متر"), value("size-3x1", "3 × 1 متر"),
    value("size-4x2", "4 × 2 متر"), value("size-6x3", "6 × 3 متر"), asYouLike("اكتب العرض والطول بالمتر في رسالة الواتساب"),
  ]),
  group("ink-colours", "عدد الألوان", [value("ink-1", "لون واحد"), value("ink-2", "لونين"), value("ink-4", "4 ألوان")]),
  group("corners", "شكل الحواف", [value("corner-square", "عادي"), value("corner-round", "دائري")]),
  group("folds", "عدد الطيات", [value("fold-0", "من غير طي"), value("fold-2", "2"), value("fold-3", "3")]),
  group("book-copies", "نوع الدفتر", [
    value("copies-0", "أصل فقط"), value("copies-1", "أصل + صورة"), value("copies-2", "أصل + صورتين"), value("copies-3", "أصل + 3 صور"),
  ]),
  group("folder-kind", "مقاس الفولدر ونوعه", [
    value("folder-half", "نص فولدر (32 × 22 سم)"), value("folder-plain", "فولدر من غير جيب (32 × 44 سم)"),
    value("folder-pocket", "فولدر بجيب ووردة (32 × 44 سم)"), value("folder-large", "فولدر كبير من غير جيب (34 × 50 سم)"),
  ]),
  group("folder-finish", "طبقة الحماية", [
    value("finish-none", "من غير"), value("finish-uv", "يوفي"), value("finish-matte", "سلفان مط"),
  ], "فولدرات"),
  group("logo-kind", "نوع اللوجو", [value("logo-word", "كتابة بس"), value("logo-mark", "رمز بس"), value("logo-both", "رمز وكتابة")]),
  group("quantity-press", "الكمية", amounts("press", [100, 200, 500, 1000, 2000, 4000]), "مطبعة أوفست"),
  group("quantity-books", "عدد الدفاتر", amounts("books", [20, 40, 80], " دفتر")),
];

interface Part {
  group: string;
  /** The values offered; all of them when absent. */
  only?: string[];
  /** Offered beside the values the file prices, for WhatsApp to confirm until
   * the owner writes a price (the owner, 31 December 2026). */
  small?: string[];
  /** What the page opens on, and what today's price is for. */
  first?: string;
  /** Groups this one takes the place of, wherever they stand. */
  instead?: string[];
  /** Old value → new value, so an addition the owner wrote stays on it. */
  keep?: Record<string, string>;
  /** The price is written but nobody said for which of these: the owner does. */
  ask?: string;
}
interface Setup { parts: Part[]; drop?: string[]; table?: string[] }

const OLD_PAPERS = ["paper-type", "heavy-paper", "card-paper"];
const SAME_PAPERS = { "paper-80": "plain-80", "paper-100": "plain-100", "paper-130": "coated-130" };
const PRESS = { group: "quantity-press", small: ["press-100", "press-200", "press-500"] };
const METRES: Part = { group: "metre-size", instead: ["size-banner"] };
const byTable = (table: string[], parts: Part[], drop: string[] = []): Setup => ({
  table, parts, drop: [...OLD_PAPERS, "sides", "quantity", "protection", ...drop].filter((id) => !parts.some((part) => part.group === id)),
});

/** Product → what it asks. Groups that are not named stay as they are. */
export const CHOICE_SETUP: Record<string, Setup> = {
  "business-cards": { parts: [{ group: "corners" }] },
  "printing-brochures": { parts: [
    { group: "print-paper", only: ["plain-80", "plain-100", "coated-130", "coated-150", "coated-200", "coated-250"], first: "plain-80", instead: OLD_PAPERS, keep: SAME_PAPERS },
    { group: "flyer-size", only: ["a5-plus", "a4-plus", "b5"], first: "a4-plus", ask: "السعر ده لمقاس إيه؟" },
    { group: "folds" },
  ] },
  "rubber-stamps": { parts: [{ group: "stamp-size" }] },
  "printing-stickers": { parts: [{ group: "sticker-size", ask: "السعر ده لمقاس إيه؟" }] },
  "notebook-covers-printing": { parts: [
    { group: "print-paper", only: ["coated-200", "coated-250", "coated-300"], first: "coated-300", instead: OLD_PAPERS, ask: "السعر ده على ورق إيه؟" },
    { group: "protection" },
  ] },
  "logo-design": { parts: [{ group: "logo-kind" }] },
  "printing-banners": { parts: [METRES] },
  "printing-flex": { parts: [METRES] },
  "printing-seethrough": { parts: [METRES] },
  "printing-canvas": { parts: [{ ...METRES, only: ["size-1x1", "size-2x1", "size-3x1", "other-size"] }] },
  "printing-vinyl": { parts: [METRES, { group: "protection" }] },
  "printing-boxes": { parts: [{ group: "box-size", instead: ["bag-size"] }], drop: ["protection"] },
  "id-cards": { parts: [], drop: ["protection"] },
  "tote-bags": { parts: [{ group: "tote-size" }, { group: "tote-print" }, { group: "ink-colours" }] },
  "booklets-catalogues": { parts: [
    { group: "print-paper", only: ["plain-80", "plain-100", "coated-115", "coated-130", "coated-150"], first: "plain-80", instead: OLD_PAPERS },
    { group: "cover-paper", first: "coated-300" }, { group: "print-size", only: ["a5", "a4", "b5"], first: "a4" },
  ] },
  // Priced by the owner's file: the parts named in `table` make its price table.
  flyers: byTable(["flyer-size", "print-paper", "sides", "quantity-press"], [
    { group: "print-paper", first: "coated-150" }, { group: "flyer-size", first: "a5-plus" }, { group: "sides" }, { ...PRESS, first: "press-1000" },
  ]),
  "printing-menus": byTable(["print-size", "print-paper", "sides", "quantity-press"], [
    { group: "print-paper", first: "coated-300" }, { group: "print-size", first: "a4" }, { group: "sides" }, { group: "protection" }, { group: "folds" }, { ...PRESS, first: "press-1000" },
  ]),
  "printing-prescriptions": byTable(["print-size", "print-paper", "ink-colours", "quantity-books"], [
    { group: "print-paper", first: "plain-80" }, { group: "print-size", first: "a5" }, { group: "ink-colours" }, { group: "quantity-books" },
  ]),
  "printing-letterheads": byTable(["print-size", "print-paper", "ink-colours", "quantity-press"], [
    { group: "print-paper", first: "plain-80" }, { group: "print-size", first: "a4" }, { group: "ink-colours", first: "ink-4" }, { ...PRESS, first: "press-1000" },
  ]),
  "printing-envelopes": byTable(["envelope-size", "ink-colours", "quantity-press"], [
    { group: "envelope-size" }, { group: "ink-colours", first: "ink-4" }, { ...PRESS, first: "press-500" },
  ]),
  "invoice-books": byTable(["print-size", "book-copies", "quantity-books"], [
    { group: "book-copies", first: "copies-1" }, { group: "print-size", first: "a5" }, { group: "quantity-books" },
  ]),
  "printing-presentation-folders": byTable(["folder-kind", "print-paper", "folder-finish", "sides", "quantity-press"], [
    { group: "folder-kind", first: "folder-pocket" }, { group: "print-paper", first: "coated-300" }, { group: "folder-finish" }, { group: "sides", first: "one-side" }, { ...PRESS, first: "press-500" },
  ]),
};

/** Printed by the metre: the file holds one price for each. */
export const METRE_PRODUCTS = ["printing-banners", "printing-vinyl", "printing-flex", "printing-seethrough", "printing-canvas"];
const BY_METRE = "للمتر";

export interface ChoiceWords { name: string; values: string[] }
export interface SetupRow {
  id: string;
  name: string;
  /** New choices, new prices from the file, or both. */
  choices?: { from: ChoiceWords[]; to: ChoiceWords[] };
  price?: { from: string; to: string; cells: number };
  /** The price has no size or paper written: one of these, by the owner. */
  ask?: { groupId: string; question: string; options: { id: string; label: string }[]; suggested: string };
  /** Its new choices are priced by the file, which is not here yet. */
  needsFile?: true;
}

const done = (config: ShopConfig, id: string) => config.choiceSetup20261231.includes(id);
const words = (config: ShopConfig, product: Product) =>
  resolveCustomerChoices(config, product).map((item) => ({ name: item.name, values: item.values.map((entry) => entry.label) }));
/** The price the shop starts from today: worked out for automatic products. */
const startOf = (config: ShopConfig, product: Product) => product.saleMode === "quote"
  ? product.startingPrice : cheapestCombination(product.pricingMode === "auto" ? autoCombinationPrices(config, product).entries : product.combinationPrices)?.price ?? "";

function assignment(config: ShopConfig, product: Product, part: Part, answer: string | undefined, priced: ReadonlySet<string> | undefined): Assignment {
  const values = config.choiceGroups.find((item) => item.id === part.group)!.values;
  const old = resolveCustomerChoices(config, { customerChoices: product.customerChoices.filter((item) => part.instead?.includes(item.groupId)) })[0];
  const offered = (id: string) => priced ? priced.has(id) : !part.only || part.only.includes(id);
  const wanted = [answer, part.first].find((id) => id && offered(id) && values.some((item) => item.id === id))
    ?? values.find((item) => offered(item.id))!.id;
  return {
    groupId: part.group, defaultValueId: wanted,
    valueOverrides: values.flatMap((item): Assignment["valueOverrides"] => {
      if (!offered(item.id)) return [{ valueId: item.id, enabled: false }];
      const before = Object.entries(part.keep ?? {}).find(([, next]) => next === item.id)?.[0];
      const addition = priced || item.id === wanted ? "0" : old?.values.find((entry) => entry.id === before)?.priceDelta ?? (item.quantity ? "0" : "");
      // A picture the owner chose for this product stays with its choice.
      const image = product.customerChoices.flatMap((entry) => entry.valueOverrides)
        .find((entry) => entry.image && (entry.valueId === item.id || entry.valueId === before))?.image;
      return addition === item.priceDelta && !image ? []
        : [{ valueId: item.id, enabled: true, priceDelta: addition, ...(image ? { image } : {}) }];
    }),
  };
}

/** Prices the owner typed for quantities the file does not have. A newer file
 * never takes them away. */
function ownSmallPrices(product: Product, setup: Setup, cells: PriceSheet["tables"][string]["cells"]) {
  const small = new Set(setup.parts.flatMap((part) => part.small ?? []));
  for (const cell of cells) for (const pick of cell.picks) small.delete(pick.valueId);
  return product.combinationPrices.filter((entry) => entry.selections.some((item) => small.has(item.valueId)));
}

/** One product with its new choices, and its table when the file has one. */
function setUp(config: ShopConfig, product: Product, answers: Record<string, string>, sheet?: PriceSheet): Product {
  const setup = CHOICE_SETUP[product.id];
  const table = setup?.table && sheet?.tables[product.id];
  const next = structuredClone(product);
  if (setup && !done(config, product.id)) {
    const replaced = new Map(setup.parts.flatMap((part) => (part.instead ?? []).map((id) => [id, part] as const)));
    const made = new Set<Part>();
    const make = (part: Part) => {
      made.add(part);
      const priced = table && setup.table!.includes(part.group)
        ? new Set([...part.small ?? [], ...table.cells.flatMap((cell) => cell.picks.filter((pick) => pick.groupId === part.group).map((pick) => pick.valueId))]) : undefined;
      return assignment(config, product, part, answers[part.group], priced);
    };
    const kept = setup.table ? [] : product.customerChoices.flatMap((item) => {
      if (setup.drop?.includes(item.groupId)) return [];
      const part = replaced.get(item.groupId);
      if (part) return made.has(part) ? [] : [make(part)];
      return setup.parts.some((entry) => entry.group === item.groupId) ? [] : [item];
    });
    const quantity = new Set(config.choiceGroups.filter((item) => item.values.some((entry) => entry.quantity)).map((item) => item.id));
    const added = setup.parts.filter((part) => !made.has(part)).map(make);
    // Quantity stays the last question, as everywhere in the shop.
    next.customerChoices = [...kept, ...added].sort((a, b) => Number(quantity.has(a.groupId)) - Number(quantity.has(b.groupId)));
    next.customerChoicesInitialized = true;
    if (setup.parts.some((part) => /مقاس/.test(config.choiceGroups.find((item) => item.id === part.group)!.name))) next.statedSize = undefined;
  }
  if (table) Object.assign(next, {
    pricingMode: "fixed", saleMode: "detailed", priceMatrixGroupIds: setup.table,
    combinationPrices: [
      ...table.cells.map(({ picks, price }) => ({ selections: picks, price, cost: "", seeded: false })),
      ...ownSmallPrices(product, setup, table.cells),
    ],
  } satisfies Partial<Product>);
  const metre = sheet?.metres[product.id];
  if (metre && product.saleMode === "quote") Object.assign(next, { startingPrice: metre, startingPriceUnit: BY_METRE } satisfies Partial<Product>);
  // A new price the owner ticks is approved, like one typed in the dashboard.
  // A price that did not move keeps the state it had.
  if (pricesOf(next) !== pricesOf(product)) {
    const start = shownStart(config, next);
    Object.assign(next, { seededPrice: false, approvedPrice: start ? String(start.price) : undefined } satisfies Partial<Product>);
  }
  return next;
}

const withGroups = (config: ShopConfig): ShopConfig => {
  const known = new Set(config.choiceGroups.map((item) => item.id));
  return { ...config, choiceGroups: [...config.choiceGroups, ...newChoiceGroups().filter((item) => !known.has(item.id))] };
};
const pricesOf = (product: Product) => JSON.stringify([product.startingPrice, product.startingPriceUnit,
  product.combinationPrices.map((entry) => `${entry.selections.map((item) => `${item.groupId}:${item.valueId}`).sort()}=${Number(entry.price)}`).sort()]);

/** What is waiting: a product leaves the list once it is set up, and comes
 * back only when a new file has other prices for it. */
export function choiceSetupRows(config: ShopConfig, sheet?: PriceSheet): SetupRow[] {
  const ready = withGroups(config);
  return config.products.flatMap((product): SetupRow[] => {
    const setup = CHOICE_SETUP[product.id];
    const waiting = !!setup && !done(config, product.id);
    if (!waiting && !sheet) return [];
    const base = { id: product.id, name: product.name };
    if (waiting && setup.table && !sheet?.tables[product.id]) return [{ ...base, needsFile: true }];
    const next = setUp(ready, product, {}, sheet);
    const moved = pricesOf(next) !== pricesOf(product);
    if (!waiting && !moved) return [];
    const asked = waiting ? setup.parts.find((part) => part.ask) : undefined;
    const options = asked && resolveCustomerChoices(ready, next).find((item) => item.id === asked.group);
    return [{
      ...base,
      ...(waiting && { choices: { from: words(config, product), to: words(ready, next) } }),
      ...(moved && { price: { from: startOf(config, product), to: startOf(ready, next), cells: next.saleMode === "quote" ? 1 : next.combinationPrices.length } }),
      ...(asked && options && { ask: { groupId: asked.group, question: asked.ask!, suggested: options.defaultValueId, options: options.values.map(({ id, label }) => ({ id, label })) } }),
    }];
  });
}

export type SetupPick = { id: string; answers: Record<string, string> };
/** Applies ticked products only. The lines are worked out here again, so a
 * request can only pick from the list. */
export function withChoiceSetup(config: ShopConfig, picks: SetupPick[], sheet?: PriceSheet): { config: ShopConfig; applied: string[] } {
  const wanted = new Map(picks.map((pick) => [pick.id, pick.answers]));
  const applied = choiceSetupRows(config, sheet).filter((row) => !row.needsFile && wanted.has(row.id)).map((row) => row.id);
  const ready = withGroups(config);
  const products = config.products.map((product) => applied.includes(product.id) ? setUp(ready, product, wanted.get(product.id)!, sheet) : product);
  const used = new Set(products.flatMap((product) => product.customerChoices.map((item) => item.groupId)));
  return {
    applied,
    config: {
      ...config, products,
      // Only the groups somebody uses are added to the choices page.
      choiceGroups: ready.choiceGroups.filter((item, index) => index < config.choiceGroups.length || used.has(item.id)),
      choiceSetup20261231: [...new Set([...config.choiceSetup20261231, ...applied.filter((id) => CHOICE_SETUP[id])])],
    },
  };
}
