import crypto from "node:crypto";
import { all, get, nowIso, run, transaction } from "@/lib/db";
import { toCents } from "@/lib/money";
import { calculateProductPrice } from "@/lib/pricing/service";
import { toPublicPrice } from "@/lib/pricing/service";
import { getSettings, estimateShippingFromSettings } from "@/lib/settings";
import { randomToken, sha256 } from "@/lib/secrets";
import type { PricedCart } from "@/lib/cart";

export const ORDER_STATUSES = [
  "new",
  "confirmed",
  "in_production",
  "ready",
  "completed",
  "cancelled",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  new: "جديد",
  confirmed: "مؤكد",
  in_production: "قيد التنفيذ",
  ready: "جاهز",
  completed: "مكتمل",
  cancelled: "ملغي",
};

export const ORDER_STATUS_MESSAGES: Record<OrderStatus, string> = {
  new: "تم استلام طلبك وهو قيد المراجعة. سنؤكد الطلب قريباً.",
  confirmed: "تم تأكيد طلبك. سنبدأ التنفيذ قريباً.",
  in_production: "طلبك قيد التنفيذ الآن.",
  ready: "طلبك جاهز. سنتواصل معك بخصوص التسليم.",
  completed: "تم تسليم طلبك. شكراً لثقتك بنا.",
  cancelled: "تم إلغاء هذا الطلب. تواصل معنا إذا كنت بحاجة إلى مساعدة.",
};

export const PAYMENT_STATUS_LABELS: Record<string, string> = {
  pending: "بانتظار الدفع",
  deposit_paid: "عربون مدفوع",
  paid: "مدفوع",
  refunded: "مسترد",
};

export type OrderRow = {
  id: string;
  number: string;
  status: OrderStatus;
  payment_status: string;
  customer_name: string;
  phone: string;
  email: string | null;
  city: string | null;
  address: string | null;
  notes: string | null;
  payment_method: string | null;
  shipping_mode: string;
  shipping_cents: number;
  subtotal_cents: number;
  discount_cents: number;
  total_cents: number;
  currency: string;
  access_token_hash: string;
  created_at: string;
  updated_at: string;
};

export type OrderItemRow = {
  id: string;
  order_id: string;
  product_id: string | null;
  product_slug: string | null;
  product_name: string;
  quantity: number;
  options_json: string;
  public_pricing_json: string;
  internal_pricing_json: string;
  pricing_rule_id: string | null;
  pricing_rule_version: number | null;
  unit_price_cents: number;
  total_cents: number;
  design_file_id: string | null;
  created_at: string;
};

export type CreateOrderInput = {
  cart: PricedCart;
  customer: {
    name: string;
    phone: string;
    email?: string;
    city?: string;
    address?: string;
    notes?: string;
  };
  paymentMethod?: string;
  idempotencyKey?: string;
};

export type CreateOrderResult =
  | { ok: true; order: OrderRow; accessToken: string }
  | { ok: false; error: string; field?: string };

function makeNumber(prefix: string): string {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const suffix = crypto.randomInt(0, 36 ** 5).toString(36).toUpperCase().padStart(5, "0");
  return `${prefix}-${date}-${suffix}`;
}

function normalizePrefix(value: string): string {
  const cleaned = value
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, "")
    .slice(0, 12);
  return cleaned || "MTB";
}

function isUniqueViolation(error: unknown, column: string): boolean {
  return (
    error instanceof Error &&
    error.message.includes("UNIQUE constraint failed") &&
    error.message.includes(column)
  );
}

function issueAccessToken(orderId: string): string {
  const token = randomToken(24);
  run(
    "UPDATE orders SET access_token_hash = ?, updated_at = ? WHERE id = ?",
    sha256(token),
    nowIso(),
    orderId,
  );
  return token;
}

export function createOrder(input: CreateOrderInput): CreateOrderResult {
  if (!input.cart.valid || input.cart.lines.length === 0) {
    return {
      ok: false,
      error: "السلة تحتوي عناصر غير مكتملة السعر. احذفها أو اطلب عرض سعر.",
    };
  }
  if (input.customer.name.length < 2) {
    return { ok: false, error: "أدخل الاسم بالكامل", field: "name" };
  }
  if (input.customer.phone.replace(/[^\d]/g, "").length < 8) {
    return { ok: false, error: "أدخل رقم هاتف صحيح", field: "phone" };
  }
  if (input.customer.phone.length > 30 || input.customer.name.length > 120) {
    return { ok: false, error: "بيانات العميل أطول من المسموح", field: "name" };
  }

  // Idempotent retry: the same browser may retry after a lost response. Return
  // the original order with a fresh access token instead of an error.
  if (input.idempotencyKey) {
    const existing = get<OrderRow>(
      "SELECT * FROM orders WHERE idempotency_key = ?",
      input.idempotencyKey,
    );
    if (existing) {
      const accessToken = issueAccessToken(existing.id);
      return { ok: true, order: existing, accessToken };
    }
  }

  const settings = getSettings();
  const currency = settings.currency || "EGP";
  const prefix = normalizePrefix(settings.orderPrefix || "MTB");
  const accessToken = randomToken(24);
  const accessTokenHash = sha256(accessToken);
  const now = nowIso();

  const subtotalCents = input.cart.subtotalCents;
  const discountCents = 0;
  const shipping = estimateShippingFromSettings(settings, subtotalCents);
  const shippingCents = shipping.cents;

  const orderId = crypto.randomUUID();
  let number = "";
  let lastError: unknown = null;

  for (let attempt = 0; attempt < 5; attempt += 1) {
    number = makeNumber(prefix);
    try {
      transaction(() => {
        run(
          `INSERT INTO orders
            (id, number, status, payment_status, customer_name, phone, email, city, address, notes,
             payment_method, shipping_mode, shipping_cents, subtotal_cents, discount_cents, total_cents,
             currency, idempotency_key, access_token_hash, created_at, updated_at)
           VALUES (?, ?, 'new', 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          orderId,
          number,
          input.customer.name,
          input.customer.phone,
          input.customer.email || null,
          input.customer.city || null,
          input.customer.address || null,
          input.customer.notes || null,
          input.paymentMethod || "manual",
          shipping.mode,
          shippingCents,
          subtotalCents,
          discountCents,
          subtotalCents + shippingCents - discountCents,
          currency,
          input.idempotencyKey || null,
          accessTokenHash,
          now,
          now,
        );

        for (const line of input.cart.lines) {
          if (!line.product || !line.ok || !line.price) {
            throw new Error("PRICING_INCOMPLETE");
          }
          const calculation = calculateProductPrice({
            productId: line.item.productId,
            pricingInput: { ...line.item.options, quantity: line.item.quantity },
          });
          if (
            !calculation.ok ||
            !calculation.result.actualPrice ||
            toCents(calculation.result.actualPrice) !== line.priceCents
          ) {
            throw new Error("PRICE_CHANGED");
          }
          const totalCents = line.priceCents;
          const unitCents =
            line.unitPrice !== null && line.unitPrice !== undefined
              ? toCents(line.unitPrice)
              : Math.round(totalCents / line.item.quantity);
          run(
            `INSERT INTO order_items
              (id, order_id, product_id, product_slug, product_name, quantity, options_json,
               config_snapshot_json, public_pricing_json, internal_pricing_json, pricing_rule_id,
               pricing_rule_version, unit_price_cents, total_cents, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            crypto.randomUUID(),
            orderId,
            line.product.id,
            line.product.slug,
            line.product.name_ar,
            line.item.quantity,
            JSON.stringify(line.item.options),
            JSON.stringify(calculation.config ?? {}),
            JSON.stringify(
              toPublicPrice(calculation.result, {
                quantity: line.item.quantity,
                currency,
                ruleVersion: calculation.rule?.version,
              }),
            ),
            JSON.stringify(calculation.result),
            calculation.rule?.id ?? null,
            calculation.rule?.version ?? null,
            unitCents,
            totalCents,
            now,
          );
        }

        run(
          `INSERT INTO order_status_history (id, order_id, status, note, actor_id, created_at)
           VALUES (?, ?, 'new', ?, NULL, ?)`,
          crypto.randomUUID(),
          orderId,
          "تم إنشاء الطلب من المتجر",
          now,
        );
      });
      lastError = null;
      break;
    } catch (error) {
      lastError = error;
      if (
        isUniqueViolation(error, "orders.number") ||
        isUniqueViolation(error, "orders.idempotency_key")
      ) {
        // A concurrent request may have created the same idempotent order.
        if (
          input.idempotencyKey &&
          isUniqueViolation(error, "orders.idempotency_key")
        ) {
          const existing = get<OrderRow>(
            "SELECT * FROM orders WHERE idempotency_key = ?",
            input.idempotencyKey,
          );
          if (existing) {
            const token = issueAccessToken(existing.id);
            return { ok: true, order: existing, accessToken: token };
          }
        }
        continue;
      }
      break;
    }
  }

  if (lastError) {
    if (lastError instanceof Error && lastError.message === "PRICING_INCOMPLETE") {
      return {
        ok: false,
        error: "تغيّر سعر أحد العناصر. حدّث السلة ثم حاول مرة أخرى.",
      };
    }
    if (lastError instanceof Error && lastError.message === "PRICE_CHANGED") {
      return {
        ok: false,
        error: "تغيّر سعر أحد العناصر. راجع السلة ثم أعد المحاولة.",
      };
    }
    return { ok: false, error: "تعذر إنشاء الطلب. حاول مرة أخرى." };
  }

  const order = getOrderByNumber(number);
  if (!order) return { ok: false, error: "تعذر إنشاء الطلب. حاول مرة أخرى." };
  return { ok: true, order, accessToken };
}

export function getOrderByNumber(number: string): OrderRow | undefined {
  return get<OrderRow>("SELECT * FROM orders WHERE number = ?", number);
}

export function getOrderById(id: string): OrderRow | undefined {
  return get<OrderRow>("SELECT * FROM orders WHERE id = ?", id);
}

export function listOrderItems(orderId: string): OrderItemRow[] {
  return all<OrderItemRow>(
    "SELECT * FROM order_items WHERE order_id = ? ORDER BY created_at ASC",
    orderId,
  );
}

export type OrderSort = "newest" | "oldest" | "number" | "total_desc" | "total_asc";

const ORDER_SORTS: Record<OrderSort, string> = {
  newest: "created_at DESC",
  oldest: "created_at ASC",
  number: "number ASC",
  total_desc: "total_cents DESC, created_at DESC",
  total_asc: "total_cents ASC, created_at DESC",
};

export type OrderListOptions = {
  status?: string;
  paymentStatus?: string;
  query?: string;
  /** Inclusive `YYYY-MM-DD` lower bound on created_at. */
  dateFrom?: string;
  /** Inclusive `YYYY-MM-DD` upper bound on created_at. */
  dateTo?: string;
  sort?: string;
  /** 1-based page. Requires `pageSize` semantics; defaults to 25 per page. */
  page?: number;
  pageSize?: number;
  limit?: number;
};

function likeEscape(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

function dayBounds(date: string | undefined): { gte?: string; lt?: string } {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return {};
  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return {};
  const next = new Date(parsed.getTime() + 24 * 60 * 60 * 1000);
  return {
    gte: parsed.toISOString(),
    lt: next.toISOString(),
  };
}

function orderWhere(options: OrderListOptions): {
  clauses: string[];
  params: (string | number)[];
} {
  const clauses: string[] = [];
  const params: (string | number)[] = [];
  if (options.status) {
    clauses.push("status = ?");
    params.push(options.status);
  }
  if (
    options.paymentStatus &&
    Object.prototype.hasOwnProperty.call(
      PAYMENT_STATUS_LABELS,
      options.paymentStatus,
    )
  ) {
    clauses.push("payment_status = ?");
    params.push(options.paymentStatus);
  }
  if (options.query) {
    clauses.push(
      "(number LIKE ? ESCAPE '\\' OR customer_name LIKE ? ESCAPE '\\' OR phone LIKE ? ESCAPE '\\')",
    );
    const like = `%${likeEscape(options.query)}%`;
    params.push(like, like, like);
  }
  const from = dayBounds(options.dateFrom);
  if (from.gte) {
    clauses.push("created_at >= ?");
    params.push(from.gte);
  }
  const to = dayBounds(options.dateTo);
  if (to.lt) {
    clauses.push("created_at < ?");
    params.push(to.lt);
  }
  return { clauses, params };
}

function pagination(options: OrderListOptions): { limit: number; offset: number } {
  if (options.page !== undefined || options.pageSize !== undefined) {
    const pageSize = Math.min(
      Math.max(Math.trunc(options.pageSize ?? 25) || 25, 1),
      100,
    );
    const page = Math.max(Math.trunc(options.page ?? 1) || 1, 1);
    return { limit: pageSize, offset: (page - 1) * pageSize };
  }
  return {
    limit: Math.min(Math.max(options.limit ?? 50, 1), 200),
    offset: 0,
  };
}

export function listOrders(options: OrderListOptions = {}): OrderRow[] {
  const { clauses, params } = orderWhere(options);
  const orderBy =
    options.sort && options.sort in ORDER_SORTS
      ? ORDER_SORTS[options.sort as OrderSort]
      : ORDER_SORTS.newest;
  const { limit, offset } = pagination(options);
  return all<OrderRow>(
    `SELECT * FROM orders ${clauses.length ? `WHERE ${clauses.join(" AND ")}` : ""}
     ORDER BY ${orderBy} LIMIT ${limit} OFFSET ${offset}`,
    ...params,
  );
}

/** Total number of orders matching the same filters as `listOrders`. */
export function countOrders(options: OrderListOptions = {}): number {
  const { clauses, params } = orderWhere(options);
  const row = get<{ count: number }>(
    `SELECT COUNT(*) AS count FROM orders ${clauses.length ? `WHERE ${clauses.join(" AND ")}` : ""}`,
    ...params,
  );
  return Number(row?.count ?? 0);
}

/**
 * @deprecated Legacy aggregate kept for compatibility only. Its
 * `revenueCents` field is completed-order face value, NOT revenue, and it
 * must never be presented as revenue. New code should use
 * `lib/dashboard.ts#getDashboardMetrics`, which classifies paid revenue
 * (confirmed payment records), unpaid order value, and quote values
 * separately.
 */
export function getOrderStats(): {
  total: number;
  newCount: number;
  inProduction: number;
  quotesNew: number;
  revenueCents: number;
} {
  const total = Number(
    get<{ count: number }>("SELECT COUNT(*) AS count FROM orders")?.count ?? 0,
  );
  const newCount = Number(
    get<{ count: number }>(
      "SELECT COUNT(*) AS count FROM orders WHERE status = 'new'",
    )?.count ?? 0,
  );
  const inProduction = Number(
    get<{ count: number }>(
      "SELECT COUNT(*) AS count FROM orders WHERE status IN ('confirmed','in_production','ready')",
    )?.count ?? 0,
  );
  const quotesNew = Number(
    get<{ count: number }>(
      "SELECT COUNT(*) AS count FROM quote_requests WHERE status = 'new'",
    )?.count ?? 0,
  );
  const revenueCents = Number(
    get<{ total: number | null }>(
      "SELECT SUM(total_cents) AS total FROM orders WHERE status = 'completed'",
    )?.total ?? 0,
  );
  return { total, newCount, inProduction, quotesNew, revenueCents };
}

const ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  new: ["confirmed", "cancelled"],
  confirmed: ["in_production", "cancelled"],
  in_production: ["ready", "cancelled"],
  ready: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
};

/** Strict forward lifecycle; same-status is an idempotent no-op. */
export function canTransitionOrderStatus(
  from: OrderStatus,
  to: OrderStatus,
): boolean {
  if (from === to) return true;
  return ORDER_TRANSITIONS[from]?.includes(to) ?? false;
}
export function allowedOrderTransitions(from: OrderStatus): OrderStatus[] {
  return [...(ORDER_TRANSITIONS[from] ?? [])];
}

export function updateOrderStatus(
  orderId: string,
  status: OrderStatus,
  actorId: string | null,
  note?: string,
  internalNote?: string,
): { changed: boolean } {
  if (!ORDER_STATUSES.includes(status)) throw new Error("INVALID_STATUS");
  return transaction(() => {
    const current = get<{ status: OrderStatus }>(
      "SELECT status FROM orders WHERE id = ?",
      orderId,
    );
    if (!current) throw new Error("ORDER_NOT_FOUND");
    // Duplicate submission (double click / form replay): same status is an
    // idempotent no-op, with no duplicate history row.
    if (current.status === status) return { changed: false };
    if (!canTransitionOrderStatus(current.status, status)) {
      throw new Error("INVALID_TRANSITION");
    }
    const now = nowIso();
    const updated = run(
      "UPDATE orders SET status = ?, updated_at = ? WHERE id = ? AND status = ?",
      status,
      now,
      orderId,
      current.status,
    );
    if (updated.changes !== 1) throw new Error("STATUS_CONFLICT");
    run(
      `INSERT INTO order_status_history
        (id, order_id, from_status, status, note, internal_note, actor_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      crypto.randomUUID(),
      orderId,
      current.status,
      status,
      note?.trim() || null,
      internalNote?.trim() || null,
      actorId,
      now,
    );
    return { changed: true };
  });
}

export function updateOrderPayment(
  orderId: string,
  paymentStatus: string,
): { changed: boolean } {
  if (!Object.keys(PAYMENT_STATUS_LABELS).includes(paymentStatus)) {
    throw new Error("INVALID_PAYMENT_STATUS");
  }
  const current = get<{ payment_status: string }>(
    "SELECT payment_status FROM orders WHERE id = ?",
    orderId,
  );
  if (!current) throw new Error("ORDER_NOT_FOUND");
  if (current.payment_status === paymentStatus) return { changed: false };
  run(
    "UPDATE orders SET payment_status = ?, updated_at = ? WHERE id = ?",
    paymentStatus,
    nowIso(),
    orderId,
  );
  return { changed: true };
}

export type OrderHistoryEntry = {
  id: string;
  from_status: string | null;
  status: string;
  /** Customer-visible message. */
  note: string | null;
  /** Admin-only note; never rendered on customer pages. */
  internal_note: string | null;
  actor_id: string | null;
  created_at: string;
};

export function listOrderHistory(orderId: string): OrderHistoryEntry[] {
  return all<OrderHistoryEntry>(
    `SELECT id, from_status, status, note, internal_note, actor_id, created_at
     FROM order_status_history
     WHERE order_id = ?
     ORDER BY created_at ASC, rowid ASC`,
    orderId,
  );
}
