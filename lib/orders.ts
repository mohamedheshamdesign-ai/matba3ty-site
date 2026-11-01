import crypto from "node:crypto";
import { all, get, nowIso, run, transaction } from "@/lib/db";
import { toCents } from "@/lib/money";
import { calculateProductPrice } from "@/lib/pricing/service";
import { toPublicPrice } from "@/lib/pricing/service";
import { getSettings } from "@/lib/settings";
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
  if (input.idempotencyKey) {
    const existing = get<{ id: string }>(
      "SELECT id FROM orders WHERE idempotency_key = ?",
      input.idempotencyKey,
    );
    if (existing) {
      return { ok: false, error: "تم إنشاء هذا الطلب بالفعل. راجع صفحة الطلب." };
    }
  }

  const settings = getSettings();
  const currency = settings.currency || "EGP";
  const prefix = settings.orderPrefix || "MTB";
  const accessToken = randomToken(24);
  const accessTokenHash = sha256(accessToken);
  const now = nowIso();

  let shippingCents = 0;
  if (settings.shippingMode === "flat") {
    const flat = Number(settings.shippingFlat || 0);
    if (Number.isFinite(flat) && flat >= 0) shippingCents = toCents(flat);
  }
  const subtotalCents = input.cart.subtotalCents;
  const discountCents = 0;
  if (settings.shippingMode === "flat" && settings.freeShippingFrom) {
    const threshold = toCents(settings.freeShippingFrom);
    if (threshold > 0 && subtotalCents >= threshold) shippingCents = 0;
  }

  const orderId = crypto.randomUUID();
  const number = makeNumber(prefix);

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
        settings.shippingMode === "flat" ? "flat" : "quote",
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
            calculation.result.ok
              ? toPublicPrice(calculation.result, {
                  quantity: line.item.quantity,
                  currency,
                  ruleVersion: calculation.rule?.version,
                })
              : { ok: false },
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
  } catch (error) {
    if (error instanceof Error && error.message === "PRICING_INCOMPLETE") {
      return {
        ok: false,
        error: "تغيّر سعر أحد العناصر. حدّث السلة ثم حاول مرة أخرى.",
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

export function listOrders(options: {
  status?: string;
  query?: string;
  limit?: number;
} = {}): OrderRow[] {
  const where: string[] = [];
  const params: (string | number)[] = [];
  if (options.status) {
    where.push("status = ?");
    params.push(options.status);
  }
  if (options.query) {
    where.push("(number LIKE ? OR customer_name LIKE ? OR phone LIKE ?)");
    const like = `%${options.query}%`;
    params.push(like, like, like);
  }
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 200);
  return all<OrderRow>(
    `SELECT * FROM orders ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
     ORDER BY created_at DESC LIMIT ${limit}`,
    ...params,
  );
}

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

export function updateOrderStatus(
  orderId: string,
  status: OrderStatus,
  actorId: string | null,
  note?: string,
): void {
  if (!ORDER_STATUSES.includes(status)) throw new Error("INVALID_STATUS");
  transaction(() => {
    run(
      "UPDATE orders SET status = ?, updated_at = ? WHERE id = ?",
      status,
      nowIso(),
      orderId,
    );
    run(
      `INSERT INTO order_status_history (id, order_id, status, note, actor_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      crypto.randomUUID(),
      orderId,
      status,
      note || null,
      actorId,
      nowIso(),
    );
  });
}

export function updateOrderPayment(
  orderId: string,
  paymentStatus: string,
): void {
  if (!Object.keys(PAYMENT_STATUS_LABELS).includes(paymentStatus)) {
    throw new Error("INVALID_PAYMENT_STATUS");
  }
  run(
    "UPDATE orders SET payment_status = ?, updated_at = ? WHERE id = ?",
    paymentStatus,
    nowIso(),
    orderId,
  );
}

export function listOrderHistory(orderId: string): {
  id: string;
  status: string;
  note: string | null;
  created_at: string;
}[] {
  return all(
    "SELECT id, status, note, created_at FROM order_status_history WHERE order_id = ? ORDER BY created_at ASC",
    orderId,
  );
}
