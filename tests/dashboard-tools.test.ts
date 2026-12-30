import ExcelJS from "exceljs";
import { expect, test, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { groupLabel, missingWeights, sharesName, suggestStaffNames } from "../src/lib/choice-names";
import { calculatorSetup } from "../src/lib/calculator-setup";
import { exportBooks } from "../src/lib/books-workbook";
import { demoConfig } from "../src/lib/seed";
import { publicCatalog } from "../src/lib/pricing";
import { choiceGroupSchema } from "../src/lib/schema";
import type { State } from "../src/lib/storage";

const groups = () => structuredClone(demoConfig.choiceGroups);

test("groups that share a name get a different second name, and the customer's name stays", () => {
  const all = groups();
  const ideas = suggestStaffNames(demoConfig, all);
  expect(ideas.size).toBeGreaterThan(1);
  expect(ideas.size).toBe(all.filter((group) => sharesName(group, all)).length);
  const named = all.map((group) => ideas.has(group.id) ? { ...group, staffName: ideas.get(group.id)! } : group);
  expect(named.some((group) => sharesName(group, named))).toBe(false);
  expect(named.map((group) => group.name)).toEqual(all.map((group) => group.name));
  expect(named.every((group) => choiceGroupSchema.safeParse(group).success)).toBe(true);
  expect(groupLabel({ name: "المقاس", staffName: "رول أب" })).toBe("المقاس (رول أب)");
  // It is a note for the team: nothing public carries it.
  const config = { ...structuredClone(demoConfig), choiceGroups: named.map((group) => ({ ...group, staffName: "سر الفريق" })) };
  expect(JSON.stringify(publicCatalog(config))).not.toContain("سر الفريق");
});

test("a kind of paper among weights is pointed out", () => {
  const values = (labels: string[]) => ({ values: labels.map((label, index) => ({ id: `v${index}`, label, hint: "", priceDelta: "", paperId: "", finishingIds: [] })) }) as never;
  expect(missingWeights(values(["80 جرام", "130 جرام", "كوشيه"]))).toEqual(["كوشيه"]);
  expect(missingWeights(values(["كوشيه 300 جرام", "350 جرام"]))).toEqual([]);
  expect(missingWeights(values(["لامع", "مطفي"]))).toEqual([]);
});

test("the calculator says what is missing and opens once a machine and a paper have a cost", () => {
  const empty = calculatorSetup({ machines: [], papers: [], sizes: [] });
  expect(empty.ready).toBe(false);
  expect(empty.steps.map((step) => step.done)).toEqual([false, false, false]);
  const paper = { ...demoConfig.papers[0], pricePerUnit: "" };
  const machine = { ...demoConfig.machines[0], method: "digital" as const, clickCostPerSheet: "" };
  expect(calculatorSetup({ machines: [machine], papers: [paper], sizes: [] }).ready).toBe(false);
  expect(calculatorSetup({ machines: [{ ...machine, clickCostPerSheet: "3" }], papers: [{ ...paper, pricePerUnit: "2" }], sizes: [] }).ready).toBe(true);
});

const entry = { by: "موظف تجريبي", at: "2026-12-01T10:00:00.000Z" };
const order = (number: string, extra: object) => ({
  number, status: "production", total: "1000", shipping: "0", paymentVerified: false, lines: [], history: [], open: true, prelaunch: true,
  customer: { name: "عميل تجريبي", phone: "01000000000", email: "", address: "" }, deposit: "500", ...extra,
}) as unknown as State["orders"][number];
const books = {
  orders: [
    order("MT-A", { payments: [{ id: "1", kind: "in", amount: "400", method: "cash", day: "2026-12-02", note: "=1+1", ...entry }, { id: "2", kind: "in", amount: "90", method: "cash", day: "2026-12-02", note: "", ...entry, voided: entry }] }),
    order("MT-B", { payments: [{ id: "3", kind: "refund", amount: "50", method: "wallet", day: "2026-11-02", note: "", ...entry }] }),
  ],
  expenses: [{ id: "4", category: "rent" as const, amount: "250.5", day: "2026-12-03", note: "", ...entry }],
};
async function open(people: boolean, month?: string) {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await exportBooks(books, people, month) as never);
  return book;
}
test("the money workbook holds the month's rows, totals Excel can redo, and no voided entry", async () => {
  const book = await open(true, "2026-12");
  expect(book.worksheets.map((page) => page.name)).toEqual(["الشهور", "فلوس وصلت", "المصاريف", "لسه عند العملاء"]);
  const paid = book.getWorksheet("فلوس وصلت")!;
  expect(paid.rowCount).toBe(3);
  expect(paid.getRow(2).values).toEqual([undefined, "2026-12-02", "MT-A", "عميل تجريبي", "01000000000", "وصل", 400, "كاش", "=1+1", "موظف تجريبي"]);
  // Typed text stays text, never a formula.
  expect(paid.getCell("H2").type).toBe(ExcelJS.ValueType.String);
  expect(paid.getCell("F3").value).toEqual({ formula: "SUM(F2:F2)", result: 400 });
  expect(book.getWorksheet("المصاريف")!.getCell("C3").value).toEqual({ formula: "SUM(C2:C2)", result: 250.5 });
  const owed = book.getWorksheet("لسه عند العملاء")!;
  expect(owed.getCell("G2").value).toBe(600);
});
test("someone without the orders permission gets no customer names or phones", async () => {
  const book = await open(false);
  const text = JSON.stringify(book.worksheets.map((page) => page.getSheetValues()));
  expect(text).not.toContain("عميل تجريبي");
  expect(text).not.toContain("01000000000");
  expect(text).toContain("MT-B");
});
