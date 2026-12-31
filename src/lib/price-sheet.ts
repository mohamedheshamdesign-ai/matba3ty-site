import "server-only";
import ExcelJS from "exceljs";
import { HttpError } from "./security";
import { validateArchive } from "./workbook";

// Reads the owner's own price workbook: the sheet «Price», where every block
// is a table of finished customer prices. Only the prices are read. The cost
// sheet beside it (paper, plates, margin) is never read, kept or logged, and
// no number from the file lives in this public repository.

export interface PriceCell { picks: { groupId: string; valueId: string }[]; price: string }
export interface PriceSheet {
  tables: Record<string, { cells: PriceCell[] }>;
  /** Product → price of one metre. */
  metres: Record<string, string>;
  /** Cells that contradict their neighbours, for the owner to look at. */
  doubts: { product: string; text: string }[];
}

type Read = (row: number, column: number) => unknown;
const col = (letters: string) => [...letters].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0);
const text = (raw: unknown) => String(raw ?? "").trim().replace(/\s+/g, " ");
const price = (raw: unknown) => {
  const amount = typeof raw === "number" ? Math.round(raw) : NaN;
  return amount > 0 && amount < 10_000_000 ? String(amount) : "";
};
const pick = (groupId: string, valueId: string) => ({ groupId, valueId });

const CODES: Record<string, string> = { A6: "a6", A5: "a5", A4: "a4", B6: "b6", B5: "b5", B4: "b4", "A6+": "a6-plus", "A5+": "a5-plus", "A4+": "a4-plus", "تحاليل": "dl", C5: "c5", C4: "c4" };
const QUANTITIES: Record<string, number[]> = { "quantity-press": [500, 1000, 2000, 4000], "quantity-books": [20, 40, 80] };

/** A block that is not where it was means another layout: stop, never guess. */
const moved = (where: string) => new HttpError(400, `ترتيب الملف اتغيّر عند «${where}». ارفع ملف «بروجرام اسعار» بنفس الترتيب.`);

const quantity = (groupId: string, raw: unknown, where: string) => {
  const amount = Number(raw);
  if (!QUANTITIES[groupId].includes(amount)) throw moved(where);
  return pick(groupId, `${groupId === "quantity-books" ? "books" : "press"}-${amount}`);
};
const size = (groupId: string, raw: unknown, where: string) => {
  const id = CODES[text(raw)];
  if (!id) throw moved(where);
  return pick(groupId, id);
};

/** Size in the rows, something else across the top, one block a quantity. */
function grid(read: Read, title: string, top: number, starts: string[], rows: number, sizes: string, quantities: string,
  across: (row: number, column: number) => { groupId: string; valueId: string } | undefined, width: number, more: PriceCell["picks"] = []): PriceCell[] {
  return starts.flatMap((start) => {
    const first = col(start);
    const amount = quantity(quantities, read(top, first), title);
    return Array.from({ length: rows }, (_, line) => {
      const row = top + 2 + line, chosen = size(sizes, read(row, first + 1), title);
      return Array.from({ length: width }, (_, step) => {
        const column = first + 2 + step, head = across(top + 1, column);
        if (!head) throw moved(title);
        return { picks: [chosen, head, amount, ...more], price: price(read(row, column)) };
      });
    }).flat();
  });
}

const FINISHES = [["finish-none", "one-side"], ["finish-none", "two-sides"], ["finish-uv", "one-side"], ["finish-uv", "two-sides"], ["finish-matte", "one-side"], ["finish-matte", "two-sides"]];
const FOLDERS: [number, string, string][] = [[62, "folder-half", "نص فولدرات"], [71, "folder-plain", "فولدرات"], [80, "folder-pocket", "فولدرات"], [89, "folder-large", "فولدرات"]];

export function readTables(read: Read): PriceSheet {
  const starts = (title: string, row: number, column = "A") => { if (text(read(row, col(column))) !== title) throw moved(title); };
  const weight = (row: number, column: number) => {
    const gsm = Number(read(row, column));
    return [90, 115, 130, 150, 170, 200, 250, 300].includes(gsm) ? pick("print-paper", `coated-${gsm}`) : undefined;
  };
  const inks = (row: number, column: number) => {
    const count = /^([124]) لون$/.exec(text(read(row, column)))?.[1];
    return count ? pick("ink-colours", `ink-${count}`) : undefined;
  };
  const cells: Record<string, PriceCell[]> = {};
  const add = (product: string, list: PriceCell[]) => { (cells[product] ??= []).push(...list.filter((cell) => cell.price)); };

  starts("دفاتر مكربن", 1);
  const copies = ["اصل فقط", "اصل + 1", "أصل + 2", "أصل +3"];
  add("invoice-books", grid(read, "دفاتر مكربن", 1, ["B", "I"], 6, "print-size", "quantity-books", (row, column) => {
    const at = copies.indexOf(text(read(row, column)));
    return at < 0 ? undefined : pick("book-copies", `copies-${at}`);
  }, 4));

  for (const [row, flyer, menu, side] of [[10, "فلاير وش", "منيوهات وش", "one-side"], [18, "فلاير وشين", "منيوهات وش وضهر", "two-sides"]] as const) {
    starts(flyer, row);
    add("flyers", grid(read, flyer, row, ["B", "M", "X"], 5, "flyer-size", "quantity-press", weight, 8, [pick("sides", side)]));
    starts(menu, row, "AL");
    add("printing-menus", grid(read, menu, row, ["AN", "AY", "BJ"], 5, "print-size", "quantity-press", weight, 8, [pick("sides", side)]));
  }
  for (const [product, title, quantities, rows] of [
    ["printing-prescriptions", "روشتات", "quantity-books", [26, 35]], ["printing-letterheads", "مراسلات", "quantity-press", [44, 53]],
  ] as const)
    for (const row of rows) {
      starts(title, row);
      const gsm = /^(80|100) جرام$/.exec(text(read(row + 4, 1)))?.[1];
      if (!gsm) throw moved(title);
      add(product, grid(read, title, row, ["B", "H", "N"], 6, "print-size", quantities, inks, 3, [pick("print-paper", `plain-${gsm}`)]));
    }
  starts("أظرف", 98);
  add("printing-envelopes", grid(read, "أظرف", 98, ["B", "H", "N"], 3, "envelope-size", "quantity-press", inks, 3));

  for (const [row, kind, title] of FOLDERS) {
    starts(title, row);
    ["B", "I", "P", "W", "AD", "AK"].forEach((start, block) => {
      const first = col(start), paper = text(read(row, first));
      const found = block < 3 ? /^(200|250|300)$/.exec(paper) : /^(145|180|250) دوبلكس$/.exec(paper);
      if (!found) throw moved(title);
      for (const step of [0, 2, 4]) {
        const amount = quantity("quantity-press", read(row + 1, first + step), title);
        add("printing-presentation-folders", FINISHES.map(([finish, side], line) => ({
          picks: [pick("folder-kind", kind), pick("print-paper", `${block < 3 ? "coated" : "duplex"}-${found[1]}`), pick("folder-finish", finish), pick("sides", side), amount],
          price: price(read(row + 2 + line, first + step + 1)),
        })));
      }
    });
  }

  const metres: Record<string, string> = {};
  for (const [row, name, product] of [[1, "بانر", "printing-banners"], [2, "فينيل", "printing-vinyl"], [3, "فيلكس", "printing-flex"], [4, "سى ثرو", "printing-seethrough"], [5, "كانفاس", "printing-canvas"]] as const) {
    starts(name, row, "AA");
    const amount = price(read(row, col("AE")));
    if (amount) metres[product] = amount;
  }
  return {
    tables: Object.fromEntries(Object.entries(cells).map(([product, list]) => [product, { cells: list }])),
    metres, doubts: Object.entries(cells).flatMap(([product, list]) => doubts(product, list)),
  };
}

/** Heavier paper, more colours, more copies, the second side and a bigger
 * quantity never cost less. Where the file says they do, someone should look. */
const LADDERS: Record<string, string[]> = {
  "print-paper": ["plain-80", "plain-100", "coated-90", "coated-115", "coated-130", "coated-150", "coated-170", "coated-200", "coated-250", "coated-300"],
  "ink-colours": ["ink-1", "ink-2", "ink-4"], "book-copies": ["copies-0", "copies-1", "copies-2", "copies-3"], sides: ["one-side", "two-sides"],
  "quantity-press": ["press-500", "press-1000", "press-2000", "press-4000"], "quantity-books": ["books-20", "books-40", "books-80"],
};
const WORDS: Record<string, string> = { "one-side": "وش", "two-sides": "وشين" };
const say = (valueId: string) => WORDS[valueId] ?? valueId.replace(/^press-/, "كمية ").replace(/^books-(\d+)/, "$1 دفتر").replace(/^ink-(\d)/, "$1 لون")
  .replace(/^plain-/, "طبع ").replace(/^coated-/, "كوشيه ").replace("-plus", "+").replace(/^copies-/, "أصل + ").replace(/^([a-z]\d)/, (code) => code.toUpperCase());

function doubts(product: string, cells: PriceCell[]): PriceSheet["doubts"] {
  const key = (picks: PriceCell["picks"]) => picks.map((item) => `${item.groupId}:${item.valueId}`).sort().join("|");
  const prices = new Map(cells.map((cell) => [key(cell.picks), Number(cell.price)]));
  return cells.flatMap((cell) => cell.picks.flatMap((item) => {
    const ladder = LADDERS[item.groupId] ?? [], next = ladder.slice(ladder.indexOf(item.valueId) + 1)
      .find((valueId) => ladder.includes(item.valueId) && prices.has(key(cell.picks.map((one) => one === item ? { ...one, valueId } : one))));
    const higher = next && prices.get(key(cell.picks.map((one) => one === item ? { ...one, valueId: next } : one)));
    if (!next || !higher || higher >= Number(cell.price)) return [];
    const rest = cell.picks.filter((one) => one !== item).map((one) => say(one.valueId)).join("، ");
    return [{ product, text: `${rest}: ${say(item.valueId)} بـ ${Number(cell.price).toLocaleString("en-US")}، و${say(next)} بـ ${higher.toLocaleString("en-US")}` }];
  }));
}

export async function readPriceSheet(bytes: Buffer): Promise<PriceSheet> {
  validateArchive(bytes);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes as unknown as Parameters<typeof workbook.xlsx.load>[0])
    .catch(() => { throw new HttpError(400, "الملف مش بيتفتح. احفظه من Excel بصيغة XLSX وجرّب تاني."); });
  const sheet = workbook.getWorksheet("Price");
  if (!sheet || sheet.rowCount > 1000 || sheet.columnCount > 200) throw new HttpError(400, "مش لاقيين ورقة «Price» في الملف.");
  return readTables((row, column) => {
    const raw = sheet.getCell(row, column).value;
    // A formula carries the number Excel last showed; an error carries none.
    const shown = raw && typeof raw === "object" && "result" in raw ? raw.result : raw;
    return typeof shown === "number" || typeof shown === "string" ? shown : undefined;
  });
}
