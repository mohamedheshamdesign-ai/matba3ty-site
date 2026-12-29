import "server-only";
import Decimal from "decimal.js";
import {
  bookEntry, live, materialState, orderMoney, shopDay,
  type Material, type Payment,
} from "./books";
import { isPrelaunch, reviewOnly } from "./prelaunch";
import type { Staff } from "./schema";
import { currentStaff, HttpError } from "./security";
import { isStaging } from "./staging";
import { audit, mutate, type Order } from "./storage";

function pastDay(day: string) {
  if (day > shopDay()) throw new HttpError(400, "التاريخ ده لسه ما جاش. راجعه.");
  if (day < "2020-01-01") throw new HttpError(400, "راجع التاريخ.");
}

/** The rest of an order, written down when staff confirm its transfer
 * receipt, so the order and the month agree on what came in. The amount is
 * zero when the whole total had been written down before. */
export function verifiedPayment(order: Order, id: string, by: string): Payment {
  const { rest } = orderMoney(order);
  return { id, kind: "in", amount: rest, method: "bank", day: shopDay(), note: "", by, at: new Date().toISOString(), verified: true };
}

/** One change to the shop's books. A repeated id answers "done" without
 * writing again, so a lost reply is always safe to send a second time. */
export async function saveBookEntry(person: Staff, raw: unknown) {
  const entry = bookEntry.parse(raw);
  // Roll prices belong with the other prices; everything else is money.
  const permission = entry.action.startsWith("roll.") ? "catalog" : "finance";
  return mutate((state) => {
    const by = currentStaff(state.staff, person, permission, state.authChanges).name;
    const at = new Date().toISOString();
    const done = (details: string) => {
      audit(state, by, `books.${entry.action}`, details);
      return { ok: true };
    };
    switch (entry.action) {
      case "payment.add":
      case "payment.void": {
        if (isStaging()) throw new HttpError(403, "المدفوعات متوقفة في نسخة الاختبار.");
        const order = state.orders.find((item) => item.id === entry.orderId && (!isPrelaunch() || item.prelaunch === true));
        if (!order) throw new HttpError(404, "الطلب مش موجود.");
        if (reviewOnly(order)) throw new HttpError(403, "ده طلب للمراجعة بس. تسجيل الفلوس بيبدأ مع الطلبات الفعلية.");
        const payments = order.payments ??= [];
        if (entry.action === "payment.void") {
          const row = payments.find((item) => item.id === entry.id);
          if (!row) throw new HttpError(404, "الدفعة مش موجودة.");
          if (row.verified) throw new HttpError(400, "الدفعة دي جاية من إيصال تحويل متأكد. لو رجّعت المبلغ، سجّله مرتجع.");
          if (row.voided) return { ok: true };
          row.voided = { by, at };
          if (new Decimal(orderMoney(order).paid).lt(0)) {
            delete row.voided;
            throw new HttpError(400, "فيه مرتجع متسجل من الدفعة دي. الغي المرتجع الأول.");
          }
          return done(`${order.number}: ${row.amount}`);
        }
        const existing = payments.find((item) => item.id === entry.id);
        if (existing) return { ok: true };
        pastDay(entry.day);
        const { paid, rest } = orderMoney(order);
        if (entry.kind === "in") {
          if (order.status === "cancelled") throw new HttpError(400, "الطلب ملغي. ما ينفعش يتسجل عليه مبلغ جديد.");
          if (new Decimal(entry.amount).gt(rest))
            throw new HttpError(400, new Decimal(rest).gt(0) ? `الباقي على الطلب ${rest} ج.م بس. راجع المبلغ.` : "الطلب مدفوع بالكامل.");
        } else if (new Decimal(entry.amount).gt(paid)) {
          throw new HttpError(400, new Decimal(paid).gt(0) ? `العميل دافع ${paid} ج.م بس. راجع المبلغ.` : "مفيش مبلغ متسجل يترجّع.");
        }
        const { id, kind, amount, method, day, note } = entry;
        payments.push({ id, kind, amount, method, day, note, by, at });
        return done(`${order.number}: ${kind === "refund" ? "-" : ""}${amount}`);
      }
      case "expense.add": {
        const expenses = state.expenses ??= [];
        if (expenses.some((item) => item.id === entry.id)) return { ok: true };
        pastDay(entry.day);
        const { id, category, amount, day, note } = entry;
        expenses.push({ id, category, amount, day, note, by, at });
        return done(`${category}: ${amount}`);
      }
      case "expense.void": {
        const row = state.expenses?.find((item) => item.id === entry.id);
        if (!row) throw new HttpError(404, "المصروف مش موجود.");
        if (row.materialId) throw new HttpError(400, "المصروف ده جاي من شرا خامة. الغي الشرا من المخزون وهو هيتلغي معاه.");
        if (row.voided) return { ok: true };
        row.voided = { by, at };
        return done(`${row.category}: ${row.amount}`);
      }
      case "material.save": {
        const materials = state.materials ??= [];
        const { id, name, unit, minimum, hidden } = entry;
        const current = materials.find((item) => item.id === id);
        if (materials.some((item) => item.id !== id && !item.hidden && !hidden && item.name === name))
          throw new HttpError(409, "فيه خامة بنفس الاسم.");
        if (current && current.unit !== unit && live(current.moves).length)
          throw new HttpError(400, "الخامة عليها حركة، فالوحدة ما ينفعش تتغير. ضيف خامة جديدة بالوحدة التانية.");
        if (current) {
          Object.assign(current, { name, unit, minimum });
          if (hidden) current.hidden = true; else delete current.hidden;
        } else materials.push({ id, name, unit, minimum, moves: [] });
        return done(name);
      }
      case "stock.add":
      case "stock.void": {
        const material = state.materials?.find((item) => item.id === entry.materialId);
        if (!material) throw new HttpError(404, "الخامة مش موجودة.");
        const negative = (item: Material) => new Decimal(materialState(item).balance).lt(0);
        if (entry.action === "stock.void") {
          const move = material.moves.find((item) => item.id === entry.id);
          if (!move) throw new HttpError(404, "الحركة مش موجودة.");
          if (move.voided) return { ok: true };
          move.voided = { by, at };
          if (negative(material)) {
            delete move.voided;
            throw new HttpError(400, "لو اتلغت، الرصيد هيبقى بالسالب. سجّل جرد بالكمية الفعلية الأول.");
          }
          const expense = state.expenses?.find((item) => item.id === move.expenseId);
          if (expense && !expense.voided) expense.voided = { by, at };
          return done(material.name);
        }
        if (material.moves.some((item) => item.id === entry.id)) return { ok: true };
        pastDay(entry.day);
        const { id, kind, quantity, day, note } = entry;
        if (kind !== "count" && new Decimal(quantity).lte(0)) throw new HttpError(400, "اكتب كمية أكبر من صفر.");
        const cost = kind === "buy" ? entry.cost : "";
        // One purchase, one amount: the linked expense takes the same id.
        const expenseId = cost && entry.expense ? id : undefined;
        material.moves.push({ id, kind, quantity, day, note, cost, by, at, ...(expenseId && { expenseId }) });
        if (negative(material)) {
          material.moves.pop();
          throw new HttpError(400, `المتسجل عندك ${materialState(material).balance} ${material.unit}. لو الرقم غلط، سجّل جرد الأول.`);
        }
        if (expenseId)
          (state.expenses ??= []).push({ id: expenseId, category: "materials", amount: cost, day, note: material.name, by, at, materialId: material.id });
        return done(`${material.name}: ${kind} ${quantity}`);
      }
      case "roll.save": {
        const rates = state.rollRates ??= [];
        const { id, name, rollWidth, materialCost, printCost, pricePerMeter, minimum, margin } = entry;
        const rate = { id, name, rollWidth, materialCost, printCost, pricePerMeter, minimum, margin };
        const index = rates.findIndex((item) => item.id === id);
        if (index < 0 && rates.length >= 60) throw new HttpError(400, "وصلت لأقصى عدد خامات.");
        if (index < 0) rates.push(rate); else rates[index] = rate;
        return done(name);
      }
      case "roll.delete": {
        const rate = state.rollRates?.find((item) => item.id === entry.id);
        if (!rate) return { ok: true };
        state.rollRates = state.rollRates!.filter((item) => item !== rate);
        return done(rate.name);
      }
    }
  });
}
