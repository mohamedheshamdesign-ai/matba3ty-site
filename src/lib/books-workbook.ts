import "server-only";
import ExcelJS from "exceljs";
import { expenseCategories, live, monthBooks, monthOf, orderMoney, paymentMethods } from "./books";
import { reviewOnly } from "./prelaunch";
import { statusName } from "./order-status";
import type { State } from "./storage";

const font = { name: "Arial", size: 11 };
const money = "#,##0.00";
type Column = { name: string; width: number; money?: true; total?: true };
type Cell = string | number | null;

/** One plain sheet: headings, rows, and totals Excel works out itself. */
function sheet(book: ExcelJS.Workbook, name: string, columns: Column[], rows: Cell[][]) {
  const page = book.addWorksheet(name, { views: [{ rightToLeft: true, state: "frozen", ySplit: 1 }] });
  page.addRow(columns.map((column) => column.name));
  for (const row of rows) page.addRow(row);
  const last = rows.length + 1;
  if (rows.length && columns.some((column) => column.total)) {
    page.addRow(columns.map((column, index) => {
      if (!column.total) return index ? null : "الإجمالي";
      const letter = page.getColumn(index + 1).letter;
      return { formula: `SUM(${letter}2:${letter}${last})`, result: rows.reduce((sum, row) => sum + Number(row[index] ?? 0), 0) };
    }));
    page.getRow(last + 1).font = { ...font, bold: true };
  }
  columns.forEach((column, index) => {
    const at = page.getColumn(index + 1);
    at.width = column.width;
    if (column.money) at.numFmt = money;
  });
  page.eachRow((row, number) => { row.font = { ...font, bold: number === 1 || number > last }; });
  page.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8ECF5" } };
  if (rows.length) page.autoFilter = { from: { row: 1, column: 1 }, to: { row: last, column: columns.length } };
}

/** The shop's money as a workbook. Who the customers are goes in only for
 * someone who may see orders. */
export async function exportBooks(state: Pick<State, "orders" | "expenses">, people: boolean, month?: string) {
  const book = new ExcelJS.Workbook();
  book.creator = "Matba3ty";
  const orders = state.orders.filter((order) => !reviewOnly(order));
  const inMonth = (day: string) => !month || monthOf(day) === month;
  const who = (order: (typeof orders)[number]) => people ? [order.customer.name, order.customer.phone] : [];
  const whoColumns: Column[] = people ? [{ name: "العميل", width: 24 }, { name: "الموبايل", width: 16 }] : [];

  sheet(book, "الشهور", [
    { name: "الشهر", width: 12 }, { name: "وصل من العملاء", width: 18, money: true, total: true }, { name: "اترجّع للعملاء", width: 18, money: true, total: true },
    { name: "المصاريف", width: 16, money: true, total: true }, { name: "الباقي", width: 16, money: true, total: true },
    { name: "طلبات اتسلّمت", width: 16, total: true }, { name: "مبيعاتها من غير الشحن", width: 22, money: true, total: true },
  ], monthBooks(orders, state.expenses ?? []).filter((row) => inMonth(row.month)).map((row) =>
    [row.month, Number(row.received), Number(row.returned), Number(row.spent), Number(row.left), row.delivered, Number(row.sales)]));

  sheet(book, "فلوس وصلت", [
    { name: "التاريخ", width: 13 }, { name: "الطلب", width: 18 }, ...whoColumns, { name: "النوع", width: 12 },
    { name: "المبلغ", width: 14, money: true, total: true }, { name: "الطريقة", width: 16 }, { name: "ملاحظة", width: 30 }, { name: "سجّلها", width: 18 },
  ], orders.flatMap((order) => live(order.payments)
    // A transfer whose confirmation was taken back is not money that came in.
    .filter((row) => inMonth(row.day) && !(row.verified && order.paymentReversed))
    .map((row) => ({ day: row.day, cells: [row.day, order.number, ...who(order), row.kind === "in" ? "وصل" : "مرتجع",
      Number(row.amount) * (row.kind === "in" ? 1 : -1), paymentMethods[row.method], row.note, row.by] as Cell[] })))
    .sort((a, b) => a.day.localeCompare(b.day)).map((row) => row.cells));

  sheet(book, "المصاريف", [
    { name: "التاريخ", width: 13 }, { name: "على إيه", width: 20 }, { name: "المبلغ", width: 14, money: true, total: true },
    { name: "ملاحظة", width: 34 }, { name: "سجّلها", width: 18 },
  ], live(state.expenses).filter((row) => inMonth(row.day)).sort((a, b) => a.day.localeCompare(b.day))
    .map((row) => [row.day, expenseCategories[row.category], Number(row.amount), row.note, row.by]));

  // What customers owe is a fact of today, whatever month is asked for.
  sheet(book, "لسه عند العملاء", [
    { name: "الطلب", width: 18 }, ...whoColumns, { name: "الحالة", width: 18 }, { name: "إجمالي الطلب", width: 16, money: true, total: true },
    { name: "وصل", width: 14, money: true, total: true }, { name: "الباقي", width: 14, money: true, total: true }, { name: "العربون المتفق عليه", width: 20, money: true },
  ], orders.map((order) => ({ order, now: orderMoney(order) })).filter(({ now }) => Number(now.rest) > 0)
    .map(({ order, now }) => [order.number, ...who(order), statusName(order), Number(order.total), Number(now.paid), Number(now.rest), order.deposit ? Number(order.deposit) : null]));

  return book.xlsx.writeBuffer();
}
