import "server-only";
import Decimal from "decimal.js";
import { randomBytes, randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { checkoutSchema, type OrderStatus, type Staff } from "./schema";
import { audit, isDemo, mutate, readState, requireCustomerRequests, type Order, type State } from "./storage";
import { currentStaff, digest, HttpError, sameHash } from "./security";
import { fixProductName } from "./display-text";
import { priceLine } from "./pricing";
import { paymobEnabled } from "./payment-settings";
import { isStaging } from "./staging";
import { isPrelaunch, reviewOnly } from "./prelaunch";

// Preview and creation require unused files. A saved checkout requires the
// same private files, now attached to that specific order.
function ownsUpload(
  state: State,
  id: string | undefined,
  purpose: "design" | "receipt",
  sessionHash: string,
  orderId?: string,
) {
  if (!id) return false;
  const files = state.uploads.filter((file) => file.id === id);
  const [file] = files;
  return (
    files.length === 1 &&
    file.purpose === purpose &&
    file.orderId === orderId &&
    !file.quotationId &&
    !!file.sessionHash &&
    sameHash(file.sessionHash, sessionHash)
  );
}

export function calculateOrder(
  state: State,
  raw: unknown,
  sessionHash: string,
  reviewBeforeTransfer = false,
  staffTechnical = false,
) {
  if (isPrelaunch() && !state.config.settings.pricesVerified)
    throw new HttpError(409, "التسعير المباشر متوقف لحين مراجعة الأسعار.");
  const input = checkoutSchema.parse(raw);
  const config = state.config;
  if ((isStaging() || isPrelaunch()) && input.payment !== "whatsapp") throw new HttpError(400, "تأكيد الطلب بيتم مع خدمة العملاء على واتساب. مفيش دفع أونلاين.");
  if (input.payment === "paymob" && (!paymobEnabled() || input.receiptId))
    throw new HttpError(400, "الدفع الإلكتروني غير متاح.");
  if ((input.payment === "cod" || input.payment === "whatsapp") && input.receiptId)
    throw new HttpError(400, "الطلب ده لا يحتاج إيصال.");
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
    if (!ownsUpload(state, line.uploadId, "design", sessionHash))
      throw new HttpError(
        400,
        "ملف التصميم مستخدم أو انتهت جلسته. راجع طلباتك ثم ارفع الملف من جديد لو محتاج.",
      );
  });
  if (
    input.receiptId &&
    !ownsUpload(state, input.receiptId, "receipt", sessionHash)
  )
    throw new HttpError(400, "راجع البيانات وحاول تاني.");
  const lines = input.lines.map((line, index) => {
    try {
      return priceLine(config, line, { staffTechnical });
    } catch {
      throw new HttpError(400, `مواصفات المنتج رقم ${index+1} في السلة اتغيرت. اختاره من جديد.`);
    }
  });
  const subtotal = lines.reduce(
    (sum, line) => sum.plus(line.price),
    new Decimal(0),
  );
  if ([shipping.fee, ...lines.map(line => line.price)].some(value => new Decimal(value).decimalPlaces() > 2))
    throw new HttpError(400, "السعر أو الشحن يحتاج مراجعة. اطلب عرض سعر قبل الدفع.");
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
  const total = subtotal.minus(discount).plus(shipping.fee);
  if (total.lte(0)) throw new HttpError(400, "راجع الإجمالي قبل تأكيد الطلب.");
  return {
    input,
    lines,
    subtotal: subtotal.toString(),
    shippingId: shipping.id,
    shipping: shipping.fee,
    shippingName: shipping.name,
    discount: discount.toString(),
    total: total.toString(),
  };
}
// Compare the job the buyer saw, including physical changes behind stable IDs.
export function reviewId(state: State, priced: ReturnType<typeof calculateOrder>) {
  const jobs = priced.lines.map(({ input, productName, options, price }) => {
    const paper = state.config.papers.find(item => item.id === input.paperId);
    const size = state.config.sizes.find(item => item.id === input.sizeId);
    return [input, productName, options, price, size?.width, size?.height, paper?.gsm, paper?.sizeCm];
  });
  const { customer, shippingId, payment, discountCode, idempotencyKey } = priced.input;
  return digest(JSON.stringify([jobs, customer, shippingId, payment, discountCode, idempotencyKey,
    priced.shippingName, priced.shipping, priced.discount, priced.total,
    ...(payment==='transfer' ? [state.config.settings.transferInstructions] : []),
    ...(priced.input.sourceQuote ? [priced.input.sourceQuote] : [])]));
}

// Run inside the same revision-checked mutation as order creation. A quote
// never overrides a catalog price or supplies a checkout artwork reference.
export function conversionSource(state: State, priced: ReturnType<typeof calculateOrder>) {
  const {sourceQuote, customer, discountCode} = priced.input;
  if (!sourceQuote) return;
  const quote = state.quotations?.find(q => q.number === sourceQuote.number);
  if (!quote?.offer || quote.status !== 'accepted' || quote.version !== sourceQuote.version ||
      (isPrelaunch() && !quote.prelaunch) ||
      quote.orderNumber || state.orders.some(order => order.sourceQuote?.number === quote.number))
    throw new HttpError(409, 'حدّث عروض الأسعار وراجع الطلب المرتبط قبل أي محاولة جديدة.');
  const amounts = quote.offerAmounts;
  const valid = (priced.input.payment==='cod' || priced.input.payment==='whatsapp') && quote.phone === customer.phone && quote.name === customer.name && !discountCode &&
    quote.destination.trim().length>=10 && deliveryAddress(customer.address)===deliveryAddress(quote.destination) &&
    quote.items.length === priced.lines.length && new Decimal(quote.offer.total).eq(priced.total) &&
    (!amounts || (amounts.length === priced.lines.length + 1 && new Decimal(amounts[priced.lines.length]).eq(priced.shipping))) &&
    quote.items.every((item, index) => {
      const line = priced.lines[index];
      const file = state.uploads.find(f=>f.id===line.input.uploadId);
      if (!file || file.path!==`${file.sessionHash}/${file.id}`) return false;
      const size = state.config.sizes.find(s => s.id === line.input.sizeId);
      return !line.input.packId && item.product === line.input.productId && fixProductName(item.title) === line.productName &&
        item.quantity === line.quantity &&
        // What the customer picked is part of the accepted offer; the count is checked on its own.
        (item.choices ?? []).every(asked => asked.quantity || line.selectedChoices?.some(pick =>
          pick.groupId === asked.groupId && pick.valueId === asked.valueId)) &&
        (!item.width || (item.width === size?.width && item.height === size.height)) &&
        (!amounts || new Decimal(amounts[index]).eq(line.price));
    });
  if (!valid) throw new HttpError(409, 'بيانات العميل أو البنود أو التسليم مش مطابقة للعرض المقبول. راجع التفاصيل مع العميل قبل تسجيل الطلب.');
  return quote;
}
function deliveryAddress(value:string) {
  return value.trim().normalize('NFC').replace(/\s+/g,' ').toLowerCase();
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

function staffOrderMatches(
  state: State,
  order: Order,
  input: CheckoutInput,
  sessionHash: string,
  agent: Staff,
) {
  // A legacy display name alone cannot establish who submitted the sale.
  if (
    !order.id ||
    !order.salesAgent ||
    !order.salesAgentIdHash ||
    !sameHash(order.salesAgentIdHash, digest(agent.id)) ||
    !order.sessionHash ||
    !sameHash(order.sessionHash, sessionHash) ||
    !isDeepStrictEqual(order.sourceQuote,input.sourceQuote) ||
    (input.sourceQuote && !state.quotations?.some(q=>q.number===input.sourceQuote?.number && q.version===input.sourceQuote.version && q.status==='accepted' && q.orderNumber===order.number)) ||
    !isDeepStrictEqual(order.customer, input.customer) ||
    !input.reviewId ||
    !input.expectedTotal ||
    !new Decimal(input.expectedTotal).eq(order.total) ||
    order.payment !== input.payment ||
    order.receiptId !== input.receiptId ||
    order.lines.length !== input.lines.length
  )
    return false;

  return (
    input.lines.every(
      ({ uploadId }, index) =>
        order.lines[index].input.uploadId === uploadId &&
        (!order.sourceQuote || state.uploads.some(file=>file.id===uploadId && file.path===`${sessionHash}/${uploadId}`)) &&
        ownsUpload(state, uploadId, "design", sessionHash, order.id),
    ) &&
    (!input.receiptId ||
      ownsUpload(state, input.receiptId, "receipt", sessionHash, order.id))
  );
}

export function savedConfirmation(
  state: State,
  input: CheckoutInput,
  sessionHash: string,
  agent?: Staff,
) {
  // Preserve guest session scoping. A staff key reused in a different
  // session must conflict before a retry can create another order.
  const matches = state.orders.filter(
    (item) =>
      item.idempotencyKey === input.idempotencyKey &&
      (agent !== undefined || sameHash(item.sessionHash, sessionHash)),
  );
  const [order] = matches;
  if (!order) return null;
  if (
    matches.length !== 1 ||
    (isPrelaunch() && !order.prelaunch) ||
    order.checkoutHash !== checkoutHash(input) ||
    (agent
      ? !staffOrderMatches(state, order, input, sessionHash, agent)
      : order.salesAgent !== undefined || order.salesAgentIdHash !== undefined)
  )
    throw new HttpError(
      409,
      agent
        ? "تعذّر تأكيد الطلب. راجع قائمة الطلبات قبل تسجيل طلب جديد."
        : "استلمنا الطلب الأول. راجع تفاصيله في التتبّع قبل إرسال طلب جديد.",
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
  employee?: Staff,
) {
  if (isPrelaunch() && !employee) {
    try { requireCustomerRequests(await readState()); }
    catch { throw new HttpError(503, "استقبال الطلبات متوقف مؤقتًا."); }
  }
  const input = checkoutSchema.parse(raw);
  if (employee && !['cod','whatsapp'].includes(input.payment)) throw new HttpError(400,'الطلب السريع بيتم تأكيده على واتساب فقط.');
  if (input.sourceQuote && !employee) throw new HttpError(403, 'تحويل العرض متاح لفريق الطلبات فقط.');
  if (input.sourceQuote && (raw as {confirmedTerms?: boolean}).confirmedTerms !== true)
    throw new HttpError(409,'أكّد مراجعة المواصفات والتسليم مع العميل.');
  const token = randomBytes(32).toString("hex");
  return mutate((state) => {
    const agent = employee && currentStaff(state.staff, employee, "orders", state.authChanges);
    const existing = savedConfirmation(state, input, sessionHash, agent);
    if (existing) return existing;
    if (!agent) {
      try { requireCustomerRequests(state); }
      catch { throw new HttpError(503, "استقبال الطلبات متوقف مؤقتًا."); }
    }
    if (!isDemo() && !isStaging() && !isPrelaunch() && !state.config.settings.pricesVerified)
      throw new HttpError(503, "الطلبات متوقفة مؤقتًا.");
    const priced = calculateOrder(state, input, sessionHash, false, !!agent);
    const source = conversionSource(state, priced);
    if (
      !input.expectedTotal ||
      !new Decimal(input.expectedTotal).eq(priced.total) ||
      input.reviewId !== reviewId(state, priced)
    )
      throw new HttpError(
        409,
        "السعر اتغير. راجع الإجمالي الجديد قبل تأكيد الطلب.",
      );
    const now = new Date().toISOString();
    const order: Order = {
      ...((isPrelaunch() || source?.prelaunch) && {prelaunch: true as const}),
      // Only the team can turn a request into a real order.
      ...(isPrelaunch() && agent && {open: true as const}),
      ...priced,
      ...(input.sourceQuote && {sourceQuote:input.sourceQuote}),
      salesAgent: agent?.name,
      salesAgentIdHash: agent && digest(agent.id),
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
    if (source) {
      source.orderNumber = order.number;
      audit(state, agent!.name, 'quotation.converted', `${source.number} ${order.number}`);
    }
    state.uploads.forEach((file) => {
      if (
        input.lines.some((line) => line.uploadId === file.id) ||
        input.receiptId === file.id
      )
        file.orderId = order.id;
    });
    audit(state, agent?.name || "guest", "order.created", order.number);
    if (isStaging()) audit(state, "staging", "notification.preview", "order.created");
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
  if (reviewOnly(order) && !["design_review", "cancelled"].includes(status))
    throw new HttpError(403, "الطلب ده للمراجعة بس. سجّله من «طلب جديد» عشان يتنفّذ.");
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
  if (status === 'ready' && (!order.job?.checked || (order.lines.length > 1 &&
      (order.job.items?.length !== order.lines.length || order.job.items.some(stage => stage !== 'finished')))))
    throw new HttpError(409, 'راجع كل بند وأكّد الجودة والكمية قبل التجهيز للشحن.');
  if (
    (status === "approved" || status === "production") &&
    !order.proof?.approvedAt
  )
    throw new HttpError(400, "لازم العميل يعتمد النسخة النهائية الأول.");
  if (
    (order.paymentReversed &&
      (status === "production" || status === "ready" || status === "shipped")) ||
    (status === "production" && !["cod", "whatsapp"].includes(order.payment) && !order.paymentVerified)
  )
    throw new HttpError(400, "راجع البيانات وحاول تاني.");
  if (status === 'production') {
    const job = order.job ?? {version:0,priority:'normal',due:'',notes:'',assignee:''};
    order.job = {...job, checked:false, version:job.version+1};
  }
  order.status = status;
  order.history.push({ status, date: new Date().toISOString() });
}
export function publicOrder(order: Order) {
  return {
    reviewOnly: reviewOnly(order),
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
    demoPayment: order.demoPayment,
    paymentVerified: order.paymentVerified,
    paymentStarted: order.paymentStarted,
    paymentReversed: order.paymentReversed,
  };
}
