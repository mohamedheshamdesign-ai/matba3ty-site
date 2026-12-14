import "server-only";
import Decimal from "decimal.js";
import { randomUUID } from "node:crypto";
import {
  configSchema,
  staffSchema,
  type ShopConfig,
  type Staff,
  type Permission,
} from "./schema";
import { audit, mutate, readState, type Order, type State } from "./storage";
import { authorize, digest, HttpError } from "./security";
import { publicCatalog } from "./pricing";
import { staffView } from "./quotations";

export const sections = [
  "papers",
  "sizes",
  "machines",
  "finishing",
  "categories",
  "products",
  "shipping",
  "discounts",
  "settings",
] as const;
export type Section = (typeof sections)[number];
export function allowed(person: Staff, permission: Permission) {
  try {
    return authorize(person, permission);
  } catch {
    return false;
  }
}
export function configVersion(config: ShopConfig) {
  return digest(JSON.stringify(config));
}
export function orderView(order: Order, finance: boolean) {
  const { tokenHash, sessionHash, idempotencyKey, checkoutHash, ...safe } = order;
  void tokenHash;
  void sessionHash;
  void idempotencyKey;
  void checkoutHash;
  return {
    ...safe,
    lines: safe.lines.map((line) =>
      finance
        ? line
        : {
            productName: line.productName,
            options: line.options,
            quantity: line.quantity,
            price: line.price,
            input: line.input,
          },
    ),
  };
}
export function report(state: State) {
  const active = state.orders.filter((order) => order.status !== "cancelled");
  const delivered = active.filter((order) => order.status === "delivered");
  const sum = (orders: Order[], field: "total" | "discount" | "shipping") =>
    orders.reduce((total, order) => total.plus(order[field]), new Decimal(0));
  const cost = delivered.reduce(
    (total, order) =>
      total.plus(
        order.lines.reduce(
          (value, line) => value.plus(line.cost),
          new Decimal(0),
        ),
      ),
    new Decimal(0),
  );
  const revenue = sum(delivered, "total").minus(sum(delivered, "shipping"));
  return {
    orders: active.length,
    delivered: delivered.length,
    booked: sum(active, "total").toString(),
    revenue: revenue.toString(),
    cost: cost.toString(),
    profit: revenue.minus(cost).toString(),
    shipping: sum(delivered, "shipping").toString(),
    discounts: sum(delivered, "discount").toString(),
  };
}
export async function adminState(person: Staff) {
  const state = await readState();
  const catalog = allowed(person, "catalog");
  const settings = allowed(person, "settings");
  const finance = allowed(person, "finance");
  return {
    salesCatalog: allowed(person, "orders")
      ? publicCatalog(state.config)
      : undefined,
    person,
    quotations: allowed(person, "orders") ? (state.quotations ?? []).map(staffView).reverse() : [],
    demo:
      process.env.NODE_ENV !== "production" &&
      process.env.MATBA3TY_DEMO === "true",
    permissions: [
      "catalog",
      "orders",
      "finance",
      "staff",
      "settings",
      "backup",
    ].filter((value) => allowed(person, value as Permission)),
    version: configVersion(state.config),
    config: catalog
      ? state.config
      : settings
        ? { settings: state.config.settings }
        : undefined,
    orders:
      allowed(person, "orders") || finance
        ? state.orders.map((order) => orderView(order, finance))
        : [],
    staff: allowed(person, "staff") ? state.staff : [],
    report: finance ? report(state) : undefined,
    audit: person.role === "owner" ? state.audit.slice(-300).reverse() : [],
    priceHistory: catalog
      ? state.priceHistory
          .slice(-50)
          .reverse()
          .map((entry) => ({
            id: entry.id,
            date: entry.date,
            actor: entry.actor,
            changes: entry.after.papers.flatMap((p) => {
              const old = entry.before.papers.find((x) => x.id === p.id);
              return old && old.pricePerUnit !== p.pricePerUnit
                ? [{ name: p.name, from: old.pricePerUnit, to: p.pricePerUnit }]
                : [];
            }),
            changed: sections.filter(
              (section) =>
                JSON.stringify(entry.before[section]) !==
                JSON.stringify(entry.after[section]),
            ),
          }))
      : [],
  };
}
export async function updateSection(
  person: Staff,
  section: Section,
  value: unknown,
  version: string,
) {
  authorize(person, section === "settings" ? "settings" : "catalog");
  return mutate((state) => {
    if (configVersion(state.config) !== version)
      throw new HttpError(
        409,
        "البيانات اتغيّرت من جهاز تاني. حدّث الصفحة وراجع تعديلاتك.",
      );
    const before = structuredClone(state.config);
    if (
      section === "products" &&
      Array.isArray(value) &&
      value.some(
        (p) =>
          p?.listed &&
          p.active &&
          Array.isArray(p.packs) && p.packs.some((pack: { cost?: string }) => !pack?.cost),
      )
    )
      throw new HttpError(400, "اكتب تكلفة كل باقة قبل تفعيل المنتج.");
    const after = configSchema.parse({ ...state.config, [section]: value });
    if (
      after.settings.transferEnabled &&
      !after.settings.transferInstructions.trim()
    )
      throw new HttpError(400, "اكتب تعليمات التحويل الأول.");
    state.config = after;
    state.priceHistory.push({
      id: randomUUID(),
      date: new Date().toISOString(),
      actor: person.name,
      before,
      after: structuredClone(after),
    });
    audit(state, person.name, `config.${section}.updated`, section);
    return { version: configVersion(after) };
  });
}
export async function saveStaff(person: Staff, raw: unknown) {
  authorize(person, "staff");
  const record = staffSchema.parse(raw);
  if (
    person.role !== "owner" &&
    (record.id === person.id ||
      record.role === "owner" ||
      record.permissions.length)
  )
    throw new HttpError(403, "تغيير الصلاحيات للمالك فقط.");
  if (record.id === person.id && (!record.active || record.role !== "owner"))
    throw new HttpError(400, "مينفعش توقف صلاحيات حسابك الحالي.");
  return mutate((state) => {
    const previous = state.staff.find((item) => item.id === record.id);
    if (
      person.role !== "owner" &&
      (previous?.role === "owner" || previous?.permissions.length)
    )
      throw new HttpError(403, "تعديل هذا الحساب للمالك فقط.");
    if (!previous) throw new HttpError(404, "الحساب مش موجود.");
    const next = state.staff.map((item) =>
      item.id === record.id ? record : item,
    );
    if (!next.some((item) => item.active && item.role === "owner"))
      throw new HttpError(400, "لازم يفضل فيه مالك واحد نشط على الأقل.");
    state.staff = next.map((p) =>
      p.id === previous.id ? { ...p, username: previous.username } : p,
    );
    audit(state, person.name, "staff.updated", record.id);
    return { ok: true };
  });
}
