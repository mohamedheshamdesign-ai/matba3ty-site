import "server-only";
import Decimal from "decimal.js";
import { createHmac } from "node:crypto";
import { z } from "zod";
import { audit, mutate, type Order, type State } from "./storage";
import { HttpError, sameHash } from "./security";
import { trackedOrder, trackingInput } from "./tracking";

import { credentials } from "./payment-settings";
export { paymobEnabled } from "./payment-settings";
function cents(total: string) {
  const value = new Decimal(total).times(100);
  if (!value.isInteger() || value.lte(0) || value.gt(Number.MAX_SAFE_INTEGER))
    throw new HttpError(400, "راجع مبلغ الدفع.");
  return value.toNumber();
}

export async function intention(order: Order) {
  const env = credentials();
  const [first, ...rest] = order.customer.name.split(/\s+/);
  const amount = cents(order.total);
  const response = await fetch("https://accept.paymob.com/v1/intention/", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(15000),
    headers: {
      Authorization: `Token ${env.PAYMOB_SECRET_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount,
      currency: "EGP",
      payment_methods: [Number(env.PAYMOB_INTEGRATION_ID)],
      special_reference: order.number,
      billing_data: {
        first_name: first,
        last_name: rest.join(" ") || first,
        phone_number: order.customer.phone,
        email: order.customer.email || undefined,
        country: "EG",
        city: order.shippingName,
        street: order.customer.address,
      },
      notification_url: new URL("/api/v1/paymob/webhook", env.SITE_URL).href,
      redirection_url: new URL("/track", env.SITE_URL).href,
    }),
  });
  if (!response.ok)
    throw new HttpError(
      502,
      "تعذر بدء الدفع. راجع الطلب قبل المحاولة مرة تانية.",
    );
  const data = z
    .object({
      client_secret: z.string().min(1),
      intention_order_id: z.coerce.number().int().positive(),
      amount: z.coerce.number(),
      currency: z.literal("EGP"),
    })
    .parse(await response.json());
  if (data.amount !== amount)
    throw new HttpError(409, "مبلغ الدفع مختلف عن الطلب.");
  const url = new URL("https://accept.paymob.com/unifiedcheckout/");
  url.searchParams.set("publicKey", env.PAYMOB_PUBLIC_KEY);
  url.searchParams.set("clientSecret", data.client_secret);
  return { providerOrder: data.intention_order_id, url: url.href };
}

export async function startPayment(raw: unknown, identity: string) {
  credentials();
  const input = trackingInput.parse(raw);
  const order = await mutate((state) => {
    const current = trackedOrder(state, input, identity);
    if (
      current.payment !== "paymob" ||
      current.paymentReversed ||
      current.paymentVerified ||
      current.status === "cancelled" ||
      current.providerOrder ||
      current.paymentStarted
    )
      throw new HttpError(
        409,
        "راجع حالة الدفع في التتبّع قبل أي محاولة جديدة.",
      );
    cents(current.total);
    current.paymentStarted = true;
    audit(state, "guest", "payment.started", current.number);
    return current;
  });
  // Never retry a provider call inside the optimistic database transaction.
  const result = await intention(order);
  await mutate((state) => {
    const current = trackedOrder(state, input, identity);
    if (current.status === "cancelled" || current.providerOrder)
      throw new HttpError(409, "راجع حالة الدفع.");
    current.providerOrder = result.providerOrder;
  });
  return { url: result.url };
}

const flag = z.boolean();
const transaction = z.object({
  type: z.literal("TRANSACTION"),
  obj: z.object({
    amount_cents: z.number().int().positive(),
    created_at: z.string(),
    currency: z.literal("EGP"),
    error_occured: flag,
    has_parent_transaction: flag,
    id: z.number().int().positive(),
    integration_id: z.number().int(),
    is_3d_secure: flag,
    is_auth: flag,
    is_capture: flag,
    is_refunded: flag,
    is_standalone_payment: flag,
    is_voided: flag,
    order: z.object({ id: z.number().int().positive() }),
    owner: z.number().int(),
    pending: flag,
    source_data: z.object({
      pan: z.string(),
      sub_type: z.string(),
      type: z.string(),
    }),
    success: flag,
  }),
});
export function verifyNotification(raw: unknown, signature: string) {
  const env = credentials();
  const t = transaction.parse(raw).obj;
  const message = [
    t.amount_cents,
    t.created_at,
    t.currency,
    t.error_occured,
    t.has_parent_transaction,
    t.id,
    t.integration_id,
    t.is_3d_secure,
    t.is_auth,
    t.is_capture,
    t.is_refunded,
    t.is_standalone_payment,
    t.is_voided,
    t.order.id,
    t.owner,
    t.pending,
    t.source_data.pan,
    t.source_data.sub_type,
    t.source_data.type,
    t.success,
  ].join("");
  const mac = createHmac("sha512", env.PAYMOB_HMAC_SECRET)
    .update(message)
    .digest("hex");
  if (
    !sameHash(mac, signature) ||
    String(t.integration_id) !== env.PAYMOB_INTEGRATION_ID
  )
    throw new HttpError(403, "تعذر تأكيد الدفع.");
  return t;
}
export function settle(state: State, t: ReturnType<typeof verifyNotification>) {
  const order = state.orders.find(
    (o) => o.payment === "paymob" && o.providerOrder === t.order.id,
  );
  if (!order || cents(order.total) !== t.amount_cents)
    throw new HttpError(409, "راجع عملية الدفع.");
  if (t.pending || t.error_occured || !t.success || t.is_auth)
    return { ok: true };
  if (t.is_refunded || t.is_voided) {
    if (!order.paymentReversed) {
      order.paymentVerified = false;
      order.paymentReversed = true;
      audit(state, "paymob", "payment.reversed", order.number);
    }
    return { ok: true };
  }
  if (!t.is_capture && !t.is_standalone_payment) return { ok: true };
  if (
    order.status === "cancelled" ||
    order.paymentReversed ||
    state.orders.some((o) => o.transactionId === t.id && o.id !== order.id)
  )
    throw new HttpError(409, "راجع عملية الدفع.");
  if (!order.paymentVerified) {
    order.paymentVerified = true;
    order.transactionId = t.id;
    audit(state, "paymob", "payment.confirmed", order.number);
  }
  return { ok: true };
}
