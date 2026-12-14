import "server-only";
import Decimal from "decimal.js";
import { randomBytes, randomUUID } from "node:crypto";
import { checkoutSchema, type OrderStatus } from "./schema";
import { audit, isDemo, mutate, type Order, type State } from "./storage";
import { digest, HttpError, sameHash } from "./security";
import { priceLine } from "./pricing";
import { paymobEnabled } from "./payment-settings";

export function calculateOrder(
  state: State,
  raw: unknown,
  sessionHash: string,
  reviewBeforeTransfer = false,
) {
  const input = checkoutSchema.parse(raw);
  const config = state.config;
  if (input.payment === "paymob" && (!paymobEnabled() || input.receiptId))
    throw new HttpError(400, "الدفع الإلكتروني غير متاح.");
  if (input.payment === "cod" && input.receiptId)
    throw new HttpError(400, "الدفع عند الاستلام لا يحتاج إيصال.");
  const shipping = config.shipping.find(
    (item) => item.id === input.shippingId && item.enabled,
  );
  if (!shipping)
    throw new HttpError(
      400,
      "اختار محافظة متاحة للشحن أو اطلب عرض سعر لمنطقتك.",
    );
  if (
    input.payment === "transfer" &&
    (!config.settings.transferEnabled ||
      !config.settings.transferInstructions ||
      (!input.receiptId && !reviewBeforeTransfer))
  )
    throw new HttpError(400, "راجع البيانات وحاول تاني.");
  const uploadIds = [
    ...input.lines.map((line) => line.uploadId),
    input.receiptId,
  ].filter(Boolean);
  if (new Set(uploadIds).size !== uploadIds.length)
    throw new HttpError(400, "راجع البيانات وحاول تاني.");
  input.lines.forEach((line) => {
    if (
      !line.uploadId ||
      !state.uploads.some(
        (file) =>
          file.id === line.uploadId &&
          sameHash(file.sessionHash, sessionHash) &&
          file.purpose === "design" &&
          !file.quotationId &&
          !file.orderId,
      )
    )
      throw new HttpError(
        400,
        "ملف التصميم مستخدم أو انتهت جلسته. راجع طلباتك ثم ارفع الملف من جديد لو محتاج.",
      );
  });
  if (
    input.receiptId &&
    !state.uploads.some(
      (file) =>
        file.id === input.receiptId &&
        sameHash(file.sessionHash, sessionHash) &&
        file.purpose === "receipt" &&
        !file.orderId,
    )
  )
    throw new HttpError(400, "راجع البيانات وحاول تاني.");
  const lines = input.lines.map((line) => {
    try {
      return priceLine(config, line);
    } catch {
      throw new HttpError(400, "مواصفات منتج في السلة اتغيرت. اختاره من جديد.");
    }
  });
  const subtotal = lines.reduce(
    (sum, line) => sum.plus(line.price),
    new Decimal(0),
  );
  if (subtotal.lt(config.settings.minimumOrder))
    throw new HttpError(
      400,
      `الحد الأدنى للطلب ${config.settings.minimumOrder} جنيه`,
    );
  let discount = new Decimal(0);
  if (input.discountCode) {
    const code = config.discounts.find(
      (item) =>
        item.code === input.discountCode.toUpperCase() &&
        item.active &&
        Date.parse(item.expires) > Date.now() &&
        subtotal.gte(item.minimum),
    );
    if (!code)
      throw new HttpError(
        400,
        "الكود غير صالح للطلب ده. راجع شروطه أو امسحه وكمّل.",
      );
    discount = subtotal
      .times(code.percent)
      .div(100)
      .toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  }
  return {
    input,
    lines,
    subtotal: subtotal.toString(),
    shipping: shipping.fee,
    shippingName: shipping.name,
    discount: discount.toString(),
    total: subtotal.minus(discount).plus(shipping.fee).toString(),
  };
}
type CheckoutInput = ReturnType<typeof checkoutSchema.parse>;

// Hash the validated request before pricing. Retries must survive catalog changes.
function checkoutHash(input: CheckoutInput) {
  return digest(
    JSON.stringify({
      ...input,
      discountCode: input.discountCode.toUpperCase(),
      expectedTotal:
        input.expectedTotal && new Decimal(input.expectedTotal).toString(),
    }),
  );
}

export function savedConfirmation(
  state: State,
  input: CheckoutInput,
  sessionHash: string,
  salesAgent?: string,
) {
  const order = state.orders.find(
    (item) =>
      item.idempotencyKey === input.idempotencyKey &&
      sameHash(item.sessionHash, sessionHash),
  );
  if (!order) return null;
  if (
    order.salesAgent !== salesAgent ||
    order.checkoutHash !== checkoutHash(input)
  )
    throw new HttpError(
      409,
      "استلمنا الطلب الأول. راجع تفاصيله في التتبّع قبل إرسال طلب جديد.",
    );
  return {
    id: order.id,
    number: order.number,
    total: order.total,
    existing: true,
  };
}

export async function createOrder(
  raw: unknown,
  sessionHash: string,
  salesAgent?: string,
) {
  const input = checkoutSchema.parse(raw);
  const token = randomBytes(32).toString("hex");
  return mutate((state) => {
    const existing = savedConfirmation(state, input, sessionHash, salesAgent);
    if (existing) return existing;
    if (!isDemo() && !state.config.settings.pricesVerified)
      throw new HttpError(503, "الطلبات متوقفة مؤقتًا.");
    const priced = calculateOrder(state, input, sessionHash);
    if (
      !input.expectedTotal ||
      !new Decimal(input.expectedTotal).eq(priced.total)
    )
      throw new HttpError(
        409,
        "السعر اتغير. راجع الإجمالي الجديد قبل تأكيد الطلب.",
      );
    const now = new Date().toISOString();
    const order: Order = {
      ...priced,
      salesAgent,
      id: randomUUID(),
      number: `MT-${randomBytes(5).toString("hex").toUpperCase()}`,
      tokenHash: digest(token),
      sessionHash,
      idempotencyKey: input.idempotencyKey,
      checkoutHash: checkoutHash(input),
      customer: input.customer,
      payment: input.payment,
      receiptId: input.receiptId,
      paymentVerified: false,
      status: "new",
      createdAt: now,
      history: [{ status: "new", date: now }],
    };
    delete (order as Partial<typeof priced>).input;
    state.orders.push(order);
    state.uploads.forEach((file) => {
      if (
        input.lines.some((line) => line.uploadId === file.id) ||
        input.receiptId === file.id
      )
        file.orderId = order.id;
    });
    audit(state, salesAgent || "guest", "order.created", order.number);
    return {
      id: order.id,
      number: order.number,
      total: order.total,
      token,
      existing: false,
    };
  });
}
export function transition(order: Order, status: OrderStatus) {
  const next: Record<OrderStatus, OrderStatus[]> = {
    new: ["design_review", "cancelled"],
    design_review: ["approved", "cancelled"],
    approved: ["production", "cancelled"],
    production: ["ready"],
    ready: ["shipped"],
    shipped: ["delivered"],
    delivered: [],
    cancelled: [],
  };
  if (!next[order.status].includes(status))
    throw new HttpError(400, "راجع البيانات وحاول تاني.");
  if (
    (status === "approved" || status === "production") &&
    !order.proof?.approvedAt
  )
    throw new HttpError(400, "لازم العميل يعتمد النسخة النهائية الأول.");
  if (
    status === "production" &&
    order.payment !== "cod" &&
    !order.paymentVerified
  )
    throw new HttpError(400, "راجع البيانات وحاول تاني.");
  order.status = status;
  order.history.push({ status, date: new Date().toISOString() });
}
export function publicOrder(order: Order) {
  return {
    id: order.id,
    number: order.number,
    status: order.status,
    proof: order.proof,
    createdAt: order.createdAt,
    history: order.history,
    lines: order.lines.map(({ productName, options, quantity, price }) => ({
      productName,
      options,
      quantity,
      price,
    })),
    subtotal: order.subtotal,
    shipping: order.shipping,
    discount: order.discount,
    total: order.total,
    payment: order.payment,
    paymentVerified: order.paymentVerified,
    paymentStarted: order.paymentStarted,
  };
}
