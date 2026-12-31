import { randomUUID } from "node:crypto";
import ExcelJS from "exceljs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { State } from "../src/lib/storage";

const saved = vi.hoisted(() => ({ state: {} as State }));
vi.mock("server-only", () => ({}));
vi.mock("../src/lib/storage", async (load) => ({
  ...await load<typeof import("../src/lib/storage")>(),
  mutate: async (operation: (state: State) => unknown) => {
    const next = structuredClone(saved.state);
    const result = operation(next);
    saved.state = next;
    return result;
  },
}));
import { applyChoiceSetup, configVersion } from "../src/lib/admin";
import { CHOICE_SETUP, choiceSetupRows, METRE_PRODUCTS, newChoiceGroups, withChoiceSetup } from "../src/lib/choice-setup";
import { cheapestCombination, combinationPriceFor } from "../src/lib/combination-price";
import { resolveCustomerChoices } from "../src/lib/customer-choices";
import { LAUNCH_PRODUCT_IDS } from "../src/lib/launch-products";
import { shownPriceApproved, shownStart } from "../src/lib/price-approval";
import { readPriceSheet, readTables } from "../src/lib/price-sheet";
import { cleanProductionState, normalizeStoredConfig } from "../src/lib/production-initialization";
import { configSchema, type ShopConfig } from "../src/lib/schema";

const col = (letters: string) => [...letters].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0);
/** A file laid out like the owner's, with made-up prices that only rise. */
function fakeFile() {
  const cells = new Map<string, unknown>();
  const put = (row: number, column: number | string, value: unknown) => cells.set(`${row}:${typeof column === "string" ? col(column) : column}`, value);
  const sizes = ["A6 ", "A5", "A4", "B6", "B5", "B4"];
  const block = (top: number, starts: [string, number][], heads: (string | number)[], names: string[], extra = 0) =>
    starts.forEach(([start, amount], at) => {
      const first = col(start);
      put(top, first, amount);
      heads.forEach((head, step) => put(top + 1, first + 2 + step, head));
      names.forEach((name, line) => {
        put(top + 2 + line, first + 1, name);
        heads.forEach((_, step) => put(top + 2 + line, first + 2 + step, 100 + extra + line * 10 + step * 100 + at * 1000));
      });
    });
  put(1, "A", "دفاتر مكربن");
  block(1, [["B", 20], ["I", 40]], ["اصل فقط ", "اصل + 1", "أصل + 2 ", "أصل +3"], sizes);
  const gsm = [90, 115, 130, 150, 170, 200, 250, 300], plus = ["A6+", "A5+", "A4+", "B5", "B4"], plain = ["A6", "A5", "A4", "B5", "B4"];
  put(10, "A", "فلاير وش"); block(10, [["B", 1000], ["M", 2000], ["X", 4000]], gsm, plus);
  put(18, "A", "فلاير وشين"); block(18, [["B", 1000], ["M", 2000], ["X", 4000]], gsm, plus, 50);
  put(10, "AL", "منيوهات وش"); block(10, [["AN", 1000], ["AY", 2000], ["BJ", 4000]], gsm, plain);
  put(18, "AL", "منيوهات وش وضهر"); block(18, [["AN", 1000], ["AY", 2000], ["BJ", 4000]], gsm, plain, 50);
  for (const [title, rows, amounts] of [["روشتات", [26, 35], [20, 40, 80]], ["مراسلات", [44, 53], [1000, 2000, 4000]]] as const)
    rows.forEach((row, at) => {
      put(row, "A", title); put(row + 4, "A", at ? "100 جرام" : "80 جرام");
      block(row, [["B", amounts[0]], ["H", amounts[1]], ["N", amounts[2]]], ["1 لون", "2 لون", "4 لون"], sizes, at * 50);
    });
  put(98, "A", "أظرف"); block(98, [["B", 500], ["H", 1000], ["N", 2000]], ["1 لون", "2 لون", "4 لون"], ["تحاليل", "C5", "C4"]);
  for (const row of [62, 71, 80, 89]) {
    put(row, "A", row === 62 ? "نص فولدرات" : "فولدرات");
    ["B", "I", "P", "W", "AD", "AK"].forEach((start, at) => {
      put(row, start, [200, 250, 300, "145 دوبلكس", "180 دوبلكس", "250 دوبلكس"][at]);
      [500, 1000, 2000].forEach((amount, step) => {
        put(row + 1, col(start) + step * 2, amount);
        for (let line = 0; line < 6; line++) put(row + 2 + line, col(start) + step * 2 + 1, 1000 + at * 100 + step * 1000 + line * 10);
      });
    });
  }
  [["بانر", 111], ["فينيل", 122], ["فيلكس", 133], ["سى ثرو", 144], ["كانفاس", 155]].forEach(([name, amount], at) => { put(at + 1, "AA", name); put(at + 1, "AE", amount); });
  return cells;
}
const reader = (cells: Map<string, unknown>) => (row: number, column: number) => cells.get(`${row}:${column}`);
const sheet = () => readTables(reader(fakeFile()));

const fresh = () => structuredClone(cleanProductionState().config);
const product = (config: ShopConfig, id: string) => config.products.find((item) => item.id === id)!;
const groups = (config: ShopConfig, id: string) => resolveCustomerChoices(config, product(config, id));
const names = (config: ShopConfig, id: string) => groups(config, id).map((group) => group.name);
const everything = (config: ShopConfig, file?: ReturnType<typeof sheet>) =>
  withChoiceSetup(config, choiceSetupRows(config, file).map((row) => ({ id: row.id, answers: {} })), file);
const opening = (config: ShopConfig, id: string) =>
  combinationPriceFor({ ...product(config, id), customerChoices: groups(config, id) }, groups(config, id).map((group) => ({ groupId: group.id, valueId: group.defaultValueId })));

describe("the owner's handwritten choices", () => {
  it("waits for the file on the products it prices, and offers the rest now", () => {
    const rows = choiceSetupRows(fresh());
    expect(rows.map((row) => row.id).sort()).toEqual(Object.keys(CHOICE_SETUP).sort());
    for (const row of rows) expect(!!row.needsFile, row.id).toBe(!!CHOICE_SETUP[row.id].table);
    for (const id of [...Object.keys(CHOICE_SETUP), ...METRE_PRODUCTS]) expect(LAUNCH_PRODUCT_IDS.has(id), id).toBe(true);
  });

  it("moves no price, and opens every priced product on a priced choice", () => {
    const before = fresh(), { config, applied } = everything(before);
    expect(applied).toHaveLength(Object.values(CHOICE_SETUP).filter((setup) => !setup.table).length);
    expect(configSchema.safeParse(config).success).toBe(true);
    for (const item of before.products) {
      const now = product(config, item.id);
      for (const key of ["combinationPrices", "startingPrice", "startingPriceUnit", "priceMatrixGroupIds", "turnaroundText"] as const)
        expect(now[key], `${item.id} ${key}`).toEqual(item[key]);
      if (applied.includes(item.id) && item.saleMode === "detailed") expect(opening(config, item.id), item.id).toBe(opening(before, item.id));
    }
    expect(choiceSetupRows(config).every((row) => row.needsFile)).toBe(true);
  });

  it("asks what the owner wrote, with the quantity last", () => {
    const { config } = everything(fresh());
    expect(names(config, "business-cards")).toEqual(["ورق الكروت", "الحماية", "الطباعة", "شكل الحواف", "الكمية"]);
    expect(groups(config, "business-cards").find((group) => group.id === "corners")!.values.map((item) => item.label)).toEqual(["عادي", "دائري"]);
    expect(groups(config, "printing-brochures").find((group) => group.id === "folds")!.values.map((item) => item.label)).toEqual(["من غير طي", "2", "3"]);
    expect(names(config, "id-cards")).toEqual(["الطباعة", "الكمية"]);
    for (const id of Object.keys(CHOICE_SETUP).filter((key) => !CHOICE_SETUP[key].table && key !== "logo-design"))
      expect(names(config, id).at(-1), id).toBe("الكمية");
  });

  it("keeps an addition on the same paper, and never prices a new one", () => {
    const before = fresh(), old = groups(before, "printing-brochures").find((group) => group.id === "paper-type")!;
    const paper = groups(everything(before).config, "printing-brochures").find((group) => group.id === "print-paper")!;
    const addition = (id: string) => paper.values.find((item) => item.id === id)!.priceDelta;
    expect(addition("coated-130")).toBe(old.values.find((item) => item.id === "paper-130")!.priceDelta);
    expect(addition("coated-250")).toBe("");
  });

  it("puts today's price on the size the owner names", () => {
    const { config } = withChoiceSetup(fresh(), [{ id: "printing-stickers", answers: { "sticker-size": "sticker-7" } }]);
    const size = groups(config, "printing-stickers").find((group) => group.id === "sticker-size")!;
    expect(size.defaultValueId).toBe("sticker-7");
    expect(Object.fromEntries(size.values.map((item) => [item.id, item.priceDelta]))).toEqual({ "sticker-5": "", "sticker-7": "0", "sticker-10": "", "other-size": "" });
  });

  it("adds only the groups in use, and leaves later edits alone", () => {
    const { config } = withChoiceSetup(fresh(), [{ id: "business-cards", answers: {} }]);
    expect(config.choiceGroups.filter((group) => newChoiceGroups().some((item) => item.id === group.id)).map((group) => group.id)).toEqual(["corners"]);
    product(config, "business-cards").customerChoices = product(config, "business-cards").customerChoices.filter((item) => item.groupId !== "corners");
    expect(choiceSetupRows(config, sheet()).some((row) => row.id === "business-cards")).toBe(false);
    expect(normalizeStoredConfig(structuredClone(config))!.choiceSetup20261231).toEqual(["business-cards"]);
  });
});

describe("the owner's price file", () => {
  it("reads every table, and says nothing about a file that agrees with itself", () => {
    const { tables, metres, doubts } = sheet();
    expect(Object.fromEntries(Object.entries(tables).map(([id, table]) => [id, table.cells.length]))).toEqual({
      "invoice-books": 48, flyers: 240, "printing-menus": 240, "printing-prescriptions": 108,
      "printing-letterheads": 108, "printing-envelopes": 27, "printing-presentation-folders": 432,
    });
    expect(metres).toEqual({ "printing-banners": "111", "printing-vinyl": "122", "printing-flex": "133", "printing-seethrough": "144", "printing-canvas": "155" });
    expect(doubts).toEqual([]);
  });

  it("prices exactly what the file says, and leaves a broken cell to WhatsApp", () => {
    const cells = fakeFile();
    cells.set(`13:${col("G")}`, 777);
    cells.delete(`12:${col("D")}`);
    const { config } = everything(fresh(), readTables(reader(cells)));
    const flyers = product(config, "flyers");
    const priceFor = (size: string, paper: string) => combinationPriceFor({ ...flyers, customerChoices: groups(config, "flyers") }, [
      { groupId: "flyer-size", valueId: size }, { groupId: "print-paper", valueId: paper }, { groupId: "sides", valueId: "one-side" }, { groupId: "quantity-press", valueId: "press-1000" }]);
    expect(priceFor("a5-plus", "coated-150")).toBe(777);
    expect(priceFor("a6-plus", "coated-90")).toBeNull();
    expect(configSchema.safeParse(config).success).toBe(true);
    for (const id of Object.keys(CHOICE_SETUP).filter((key) => CHOICE_SETUP[key].table)) {
      expect(opening(config, id), id).toBeGreaterThan(0);
      expect(product(config, id).pricingMode).toBe("fixed");
      expect(cheapestCombination(product(config, id).combinationPrices)).toBeDefined();
    }
    expect(product(config, "printing-canvas")).toMatchObject({ startingPrice: "155", startingPriceUnit: "للمتر" });
  });

  it("points at a price that contradicts its neighbour", () => {
    const cells = fakeFile();
    cells.set(`14:${col("E")}`, 9999);
    const { doubts } = readTables(reader(cells));
    expect(doubts.some((doubt) => doubt.product === "flyers" && /A4\+.*كوشيه 115 بـ 9,999/.test(doubt.text))).toBe(true);
  });

  it("refuses a file whose tables moved", () => {
    const cells = fakeFile();
    cells.set(`18:1`, "حاجة تانية");
    expect(() => readTables(reader(cells))).toThrow(/ترتيب الملف اتغيّر/);
  });

  it("comes back with new prices only, over the owner's own edits", () => {
    const first = everything(fresh(), sheet()).config;
    expect(choiceSetupRows(first, sheet())).toEqual([]);
    product(first, "flyers").customerChoices.find((item) => item.groupId === "print-paper")!.valueOverrides.push({ valueId: "coated-90", enabled: false });
    const cells = fakeFile();
    cells.set(`13:${col("G")}`, 888);
    const next = readTables(reader(cells));
    expect(choiceSetupRows(first, next).map((row) => [row.id, !!row.choices, !!row.price])).toEqual([["flyers", false, true]]);
    const second = withChoiceSetup(first, [{ id: "flyers", answers: {} }], next).config;
    expect(product(second, "flyers").customerChoices).toEqual(product(first, "flyers").customerChoices);
  });

  it("keeps small quantities for WhatsApp, and the price the owner writes for one", () => {
    const { config } = everything(fresh(), sheet());
    const amounts = (id: string) => groups(config, id).find((group) => group.values.some((item) => item.quantity))!.values.map((item) => item.quantity);
    for (const id of ["flyers", "printing-menus", "printing-letterheads"]) expect(amounts(id).slice(0, 4), id).toEqual([100, 200, 500, 1000]);
    for (const id of ["printing-envelopes", "printing-presentation-folders"]) expect(amounts(id).slice(0, 3), id).toEqual([100, 200, 500]);
    const flyers = product(config, "flyers");
    const picks = (amount: string) => [
      { groupId: "flyer-size", valueId: "a5-plus" }, { groupId: "print-paper", valueId: "coated-150" }, { groupId: "sides", valueId: "one-side" }, { groupId: "quantity-press", valueId: amount }];
    const priceFor = (amount: string) => combinationPriceFor({ ...flyers, customerChoices: groups(config, "flyers") }, picks(amount));
    expect(priceFor("press-100")).toBeNull();
    expect(priceFor("press-1000")).toBeGreaterThan(0);

    flyers.combinationPrices.push({ selections: picks("press-100"), price: "55", cost: "", seeded: false });
    expect(choiceSetupRows(config, sheet())).toEqual([]);
    const cells = fakeFile();
    cells.set(`13:${col("G")}`, 888);
    const again = product(withChoiceSetup(config, [{ id: "flyers", answers: {} }], readTables(reader(cells))).config, "flyers");
    expect(again.combinationPrices).toHaveLength(241);
    expect(again.combinationPrices.at(-1)?.price).toBe("55");
  });

  it("approves the price the owner ticked, and no other", () => {
    const before = fresh();
    for (const id of ["printing-menus", "printing-banners"]) product(before, id).approvedPrice = "1";
    const same = choiceSetupRows(before, sheet()).filter((row) => !row.price).map((row) => row.id);
    const { config, applied } = everything(before, sheet());
    const moved = applied.filter((id) => !same.includes(id));
    expect(moved.length).toBeGreaterThan(6);
    for (const id of moved) {
      expect(product(config, id).approvedPrice, id).toBe(String(shownStart(config, product(config, id))!.price));
      expect(shownPriceApproved(config, product(config, id)), id).toBe(true);
    }
    for (const id of applied.filter((item) => same.includes(item))) {
      expect(product(config, id).approvedPrice, id).toBe(product(before, id).approvedPrice);
      expect(product(config, id).seededPrice, id).toBe(product(before, id).seededPrice);
    }
  });

  it("reads a real XLSX, by the numbers Excel last showed", async () => {
    const workbook = new ExcelJS.Workbook(), page = workbook.addWorksheet("Price");
    for (const [key, value] of fakeFile()) {
      const [row, column] = key.split(":").map(Number);
      page.getCell(row, column).value = typeof value === "number" && row > 11 ? { formula: "1+1", result: value } : value as string;
    }
    expect(await readPriceSheet(Buffer.from(await workbook.xlsx.writeBuffer()))).toEqual(sheet());
    const other = new ExcelJS.Workbook();
    other.addWorksheet("products");
    await expect(readPriceSheet(Buffer.from(await other.xlsx.writeBuffer()))).rejects.toMatchObject({ status: 400 });
  });
});

describe("saving it", () => {
  const owner = { id: randomUUID(), username: "owner", name: "Demo owner", role: "owner" as const, permissions: [], active: true };
  const packer = { ...owner, id: randomUUID(), username: "packer", role: "sales" as const };
  beforeEach(() => {
    saved.state = { config: fresh(), staff: [owner, packer], orders: [], uploads: [], audit: [], priceHistory: [] } as unknown as State;
  });
  const save = (who: typeof owner | typeof packer, version = configVersion(saved.state.config)) =>
    applyChoiceSetup(who as Parameters<typeof applyChoiceSetup>[0], [{ id: "flyers", answers: {} }], version, sheet());

  it("is for catalogue staff only, against the version they looked at, and is written down", async () => {
    await expect(save(packer)).rejects.toMatchObject({ status: 403 });
    await expect(save(owner, "0".repeat(64))).rejects.toMatchObject({ status: 409 });
    expect(await save(owner)).toMatchObject({ applied: 1 });
    expect(product(saved.state.config, "flyers").combinationPrices).toHaveLength(240);
    expect(saved.state.audit.at(-1)?.action).toBe("config.choice-setup.applied");
  });
});
