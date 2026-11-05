import crypto from "node:crypto";
import { all, get, nowIso, run, transaction } from "@/lib/db";
import { randomToken, sha256 } from "@/lib/secrets";
import { getSettings, estimateShippingFromSettings } from "@/lib/settings";

export const QUOTE_STATUSES = [
  "new",
  "reviewing",
  "quoted",
  "accepted",
  "rejected",
  "converted",
] as const;

export type QuoteStatus = (typeof QUOTE_STATUSES)[number];

export const QUOTE_STATUS_MESSAGES: Record<QuoteStatus, string> = {
  new: "تم استلام طلب عرض السعر وهو قيد المراجعة.",
  reviewing: "طلبك قيد المراجعة. سنرد بعرض السعر بعد مراجعة التفاصيل.",
  quoted: "تم إرسال عرض السعر. راجع المبلغ والخطوة التالية.",
  accepted: "تم قبول عرض السعر. سنتواصل معك لإتمام الطلب.",
  rejected: "تم رفض هذا الطلب. تواصل معنا إذا كنت بحاجة إلى مساعدة.",
  converted: "تم تحويل هذا الطلب إلى طلب. راجع صفحة الطلب لمتابعة حالته.",
};

export const QUOTE_STATUS_LABELS: Record<QuoteStatus, string> = {
  new: "جديد",
  reviewing: "قيد المراجعة",
  quoted: "تم إرسال عرض السعر",
  accepted: "مقبول",
  rejected: "مرفوض",
  converted: "تم تحويله لطلب",
};

export type QuoteRow = {
  id: string;
  number: string;
  customer_name: string;
  phone: string;
  email: string | null;
  product_id: string | null;
  product_name: string;
  config_json: string;
  notes: string | null;
  status: QuoteStatus;
  quoted_amount_cents: number | null;
  admin_response: string | null;
  converted_order_id: string | null;
  access_token_hash: string;
  created_at: string;
  updated_at: string;
};

export type CreateQuoteInput = {
  customerName: string;
  phone: string;
  email?: string;
  productId?: string;
  productName: string;
  config?: Record<string, unknown>;
  notes?: string;
};

export type CreateQuoteResult =
  | { ok: true; quote: QuoteRow; accessToken: string }
  | { ok: false; error: string; field?: string };

function makeQuoteNumber(): string {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const suffix = crypto
    .randomInt(0, 36 ** 5)
    .toString(36)
    .toUpperCase()
    .padStart(5, "0");
  return `Q-${date}-${suffix}`;
}

export function createQuote(input: CreateQuoteInput): CreateQuoteResult {
  if (input.customerName.trim().length < 2) {
    return { ok: false, error: "أدخل الاسم بالكامل", field: "name" };
  }
  if (input.phone.replace(/[^\d]/g, "").length < 8) {
    return { ok: false, error: "أدخل رقم هاتف صحيح", field: "phone" };
  }
  if (!input.productName.trim()) {
    return { ok: false, error: "حدد نوع المطبوعات المطلوبة", field: "product" };
  }

  const token = randomToken(24);
  const id = crypto.randomUUID();
  const now = nowIso();

  let number = "";
  let inserted = false;
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    number = makeQuoteNumber();
    try {
      transaction(() => {
        run(
          `INSERT INTO quote_requests
            (id, number, customer_name, phone, email, product_id, product_name, config_json, notes,
             status, access_token_hash, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?, ?, ?)`,
          id,
          number,
          input.customerName.trim(),
          input.phone.trim(),
          input.email?.trim() || null,
          input.productId || null,
          input.productName.trim(),
          JSON.stringify(input.config ?? {}),
          input.notes?.trim() || null,
          sha256(token),
          now,
          now,
        );
        // Quote lifecycle starts here so the customer and admin timelines are
        // never empty and every status change is auditable.
        run(
          `INSERT INTO quote_status_history
            (id, quote_id, from_status, status, note, internal_note, actor_id, created_at)
           VALUES (?, ?, NULL, 'new', ?, NULL, NULL, ?)`,
          crypto.randomUUID(),
          id,
          QUOTE_STATUS_MESSAGES.new,
          now,
        );
      });
      inserted = true;
      break;
    } catch (error) {
      lastError = error;
      if (
        error instanceof Error &&
        error.message.includes("UNIQUE constraint failed") &&
        error.message.includes("quote_requests.number")
      ) {
        continue;
      }
      break;
    }
  }

  if (!inserted) {
    if (lastError) {
      return { ok: false, error: "تعذر إنشاء طلب عرض السعر. حاول مرة أخرى." };
    }
    return { ok: false, error: "تعذر إنشاء طلب عرض السعر. حاول مرة أخرى." };
  }

  const quote = getQuoteByNumber(number);
  if (!quote) return { ok: false, error: "تعذر إنشاء طلب عرض السعر" };
  return { ok: true, quote, accessToken: token };
}

export function getQuoteByNumber(number: string): QuoteRow | undefined {
  return get<QuoteRow>(
    "SELECT * FROM quote_requests WHERE number = ?",
    number.trim().toUpperCase(),
  );
}

export function getQuoteById(id: string): QuoteRow | undefined {
  return get<QuoteRow>("SELECT * FROM quote_requests WHERE id = ?", id);
}

export type QuoteSort = "newest" | "oldest" | "number" | "amount_desc" | "amount_asc";

const QUOTE_SORTS: Record<QuoteSort, string> = {
  newest: "created_at DESC",
  oldest: "created_at ASC",
  number: "number ASC",
  amount_desc: "quoted_amount_cents DESC, created_at DESC",
  amount_asc: "quoted_amount_cents ASC, created_at DESC",
};

export type QuoteListOptions = {
  status?: string;
  query?: string;
  /** Inclusive `YYYY-MM-DD` lower bound on created_at. */
  dateFrom?: string;
  /** Inclusive `YYYY-MM-DD` upper bound on created_at. */
  dateTo?: string;
  sort?: string;
  page?: number;
  pageSize?: number;
  limit?: number;
};

function quoteLikeEscape(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

function quoteDayBounds(date: string | undefined): { gte?: string; lt?: string } {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return {};
  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return {};
  const next = new Date(parsed.getTime() + 24 * 60 * 60 * 1000);
  return {
    gte: parsed.toISOString(),
    lt: next.toISOString(),
  };
}

function quoteWhere(options: QuoteListOptions): {
  clauses: string[];
  params: (string | number)[];
} {
  const clauses: string[] = [];
  const params: (string | number)[] = [];
  if (options.status) {
    clauses.push("status = ?");
    params.push(options.status);
  }
  if (options.query) {
    clauses.push(
      "(number LIKE ? ESCAPE '\\' OR customer_name LIKE ? ESCAPE '\\' OR phone LIKE ? ESCAPE '\\' OR product_name LIKE ? ESCAPE '\\')",
    );
    const like = `%${quoteLikeEscape(options.query)}%`;
    params.push(like, like, like, like);
  }
  const from = quoteDayBounds(options.dateFrom);
  if (from.gte) {
    clauses.push("created_at >= ?");
    params.push(from.gte);
  }
  const to = quoteDayBounds(options.dateTo);
  if (to.lt) {
    clauses.push("created_at < ?");
    params.push(to.lt);
  }
  return { clauses, params };
}

function quotePagination(options: QuoteListOptions): { limit: number; offset: number } {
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

export function listQuotes(options: QuoteListOptions = {}): QuoteRow[] {
  const { clauses, params } = quoteWhere(options);
  const orderBy =
    options.sort && options.sort in QUOTE_SORTS
      ? QUOTE_SORTS[options.sort as QuoteSort]
      : QUOTE_SORTS.newest;
  const { limit, offset } = quotePagination(options);
  return all<QuoteRow>(
    `SELECT * FROM quote_requests ${clauses.length ? `WHERE ${clauses.join(" AND ")}` : ""}
     ORDER BY ${orderBy} LIMIT ${limit} OFFSET ${offset}`,
    ...params,
  );
}

/** Total number of quotes matching the same filters as `listQuotes`. */
export function countQuotes(options: QuoteListOptions = {}): number {
  const { clauses, params } = quoteWhere(options);
  const row = get<{ count: number }>(
    `SELECT COUNT(*) AS count FROM quote_requests ${clauses.length ? `WHERE ${clauses.join(" AND ")}` : ""}`,
    ...params,
  );
  return Number(row?.count ?? 0);
}

/**
 * Batched lookup of the order numbers produced by converting quotes.
 * A single query for a whole listing page (no per-row query).
 */
export function getConvertedOrderNumbers(
  quoteIds: string[],
): Map<string, string> {
  const ids = [...new Set(quoteIds.filter(Boolean))];
  const numbers = new Map<string, string>();
  if (ids.length === 0) return numbers;
  const placeholders = ids.map(() => "?").join(", ");
  const rows = all<{ quote_id: string; number: string }>(
    `SELECT q.id AS quote_id, o.number AS number
       FROM quote_requests q
       JOIN orders o ON o.id = q.converted_order_id
      WHERE q.id IN (${placeholders})`,
    ...ids,
  );
  for (const row of rows) numbers.set(row.quote_id, row.number);
  return numbers;
}

const QUOTE_TRANSITIONS: Record<QuoteStatus, readonly QuoteStatus[]> = {
  new: ["reviewing", "rejected"],
  reviewing: ["quoted", "rejected"],
  quoted: ["reviewing", "accepted", "rejected"],
  accepted: [],
  rejected: [],
  converted: [],
};

/** Strict lifecycle. Direct update to `converted` is forbidden — use convertQuoteToOrder. */
export function canTransitionQuoteStatus(from: QuoteStatus, to: QuoteStatus): boolean {
  if (from === to) return true;
  if (to === "converted") return false;
  return QUOTE_TRANSITIONS[from]?.includes(to) ?? false;
}
export function allowedQuoteTransitions(from: QuoteStatus): QuoteStatus[] {
  return [...(QUOTE_TRANSITIONS[from] ?? [])];
}

export function updateQuote(input: {
  id: string;
  status: QuoteStatus;
  quotedAmountCents?: number | null;
  adminResponse?: string | null;
  actorId: string | null;
  /** Customer-visible message stored in the status timeline. */
  note?: string;
  /** Admin-only note; never shown to customers. */
  internalNote?: string;
}): { changed: boolean } {
  if (!QUOTE_STATUSES.includes(input.status)) throw new Error("INVALID_STATUS");
  return transaction(() => {
    const current = get<{
      status: QuoteStatus;
      quoted_amount_cents: number | null;
      admin_response: string | null;
    }>(
      "SELECT status, quoted_amount_cents, admin_response FROM quote_requests WHERE id = ?",
      input.id,
    );
    if (!current) throw new Error("QUOTE_NOT_FOUND");

    // Preserve the quoted price unless a new amount is explicitly supplied.
    const nextAmount =
      input.quotedAmountCents === undefined
        ? current.quoted_amount_cents
        : input.quotedAmountCents;
    const nextResponse =
      input.adminResponse === undefined
        ? current.admin_response
        : input.adminResponse?.trim() || null;

    if (
      (input.status === "quoted" || input.status === "accepted") &&
      (nextAmount === null || nextAmount <= 0) &&
      current.status === input.status
    ) {
      throw new Error("QUOTE_AMOUNT_REQUIRED");
    }

    // Same-status submissions update the persistent customer response/price
    // but never append a duplicate status-history row. This makes double
    // clicks and form replays harmless.
    if (current.status === input.status) {
      if (
        nextAmount === current.quoted_amount_cents &&
        nextResponse === current.admin_response
      ) {
        return { changed: false };
      }
      const updated = run(
        `UPDATE quote_requests
         SET quoted_amount_cents = ?, admin_response = ?, updated_at = ?
         WHERE id = ? AND status = ?`,
        nextAmount,
        nextResponse,
        nowIso(),
        input.id,
        current.status,
      );
      if (updated.changes !== 1) throw new Error("STATUS_CONFLICT");
      return { changed: true };
    }

    if (!canTransitionQuoteStatus(current.status, input.status)) {
      throw new Error("INVALID_TRANSITION");
    }
    if (
      (input.status === "quoted" || input.status === "accepted") &&
      (nextAmount === null || nextAmount <= 0)
    ) {
      throw new Error("QUOTE_AMOUNT_REQUIRED");
    }

    const updated = run(
      `UPDATE quote_requests
       SET status = ?, quoted_amount_cents = ?, admin_response = ?, updated_at = ?
       WHERE id = ? AND status = ?`,
      input.status,
      nextAmount,
      nextResponse,
      nowIso(),
      input.id,
      current.status,
    );
    if (updated.changes !== 1) throw new Error("STATUS_CONFLICT");
    run(
      `INSERT INTO quote_status_history
        (id, quote_id, from_status, status, note, internal_note, actor_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      crypto.randomUUID(),
      input.id,
      current.status,
      input.status,
      input.note?.trim() || null,
      input.internalNote?.trim() || null,
      input.actorId,
      nowIso(),
    );
    return { changed: true };
  });
}

export type QuoteHistoryEntry = {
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

export function listQuoteHistory(quoteId: string): QuoteHistoryEntry[] {
  return all<QuoteHistoryEntry>(
    `SELECT id, from_status, status, note, internal_note, actor_id, created_at
     FROM quote_status_history
     WHERE quote_id = ?
     ORDER BY created_at ASC, rowid ASC`,
    quoteId,
  );
}

function makeOrderNumber(prefix: string): string {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const suffix = crypto.randomInt(0, 36 ** 5).toString(36).toUpperCase().padStart(5, "0");
  return `${prefix}-${date}-${suffix}`;
}

/**
 * Convert an accepted quote into an order.
 * - Only `accepted` quotes with a positive quoted amount can convert.
 * - The quoted amount is the snapshot subtotal; it is never recalculated.
 * - Shipping is added using the same settings helper as checkout.
 * - Idempotent: a converted quote returns its existing order (new access token)
 *   and never creates a second order or a duplicate history row.
 * - Duplicate prevention: idempotency_key `quote:<id>` is UNIQUE in orders and
 *   the quote status update is guarded by `WHERE status = 'accepted'`.
 */
export function convertQuoteToOrder(
  quoteId: string,
  actorId: string | null,
): { orderId: string; number: string; accessToken: string; created: boolean } {
  const quote = getQuoteById(quoteId);
  if (!quote) throw new Error("QUOTE_NOT_FOUND");

  const findExistingOrder = () => {
    const byKey = get<{ id: string; number: string }>(
      "SELECT id, number FROM orders WHERE idempotency_key = ?",
      `quote:${quoteId}`,
    );
    if (byKey) return byKey;
    // Backward compatibility: quotes converted before the idempotency key was
    // introduced still point at their order through `converted_order_id`.
    const current = getQuoteById(quoteId);
    if (!current?.converted_order_id) return undefined;
    return get<{ id: string; number: string }>(
      "SELECT id, number FROM orders WHERE id = ?",
      current.converted_order_id,
    );
  };

  const existingToken = (orderId: string): string => {
    const accessToken = randomToken(24);
    run(
      "UPDATE orders SET access_token_hash = ?, updated_at = ? WHERE id = ?",
      sha256(accessToken),
      nowIso(),
      orderId,
    );
    return accessToken;
  };

  // Fast idempotent path: the quote is already converted.
  if (quote.status === "converted" || quote.converted_order_id) {
    const existing = findExistingOrder();
    if (!existing) throw new Error("CONVERSION_FAILED");
    return {
      orderId: existing.id,
      number: existing.number,
      accessToken: existingToken(existing.id),
      created: false,
    };
  }
  if (quote.status !== "accepted") throw new Error("QUOTE_NOT_ACCEPTED");
  if (quote.quoted_amount_cents === null || quote.quoted_amount_cents <= 0) {
    throw new Error("QUOTE_AMOUNT_REQUIRED");
  }

  const settings = getSettings();
  const currency = settings.currency || "EGP";
  const prefix =
    (settings.orderPrefix || "MTB")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, "")
      .slice(0, 12) || "MTB";
  const orderId = crypto.randomUUID();
  const accessToken = randomToken(24);
  const now = nowIso();
  let number = "";
  let created = false;
  let lastError: unknown = null;

  type ConversionResult =
    | { created: true }
    | { created: false; existing: { id: string; number: string } };

  for (let attempt = 0; attempt < 5 && !created; attempt += 1) {
    number = makeOrderNumber(prefix);
    try {
      const result = transaction<ConversionResult>(() => {
        // Re-read inside the write transaction: concurrent conversions must
        // never create two orders or two "converted" history rows.
        const fresh = getQuoteById(quoteId);
        if (!fresh) throw new Error("QUOTE_NOT_FOUND");
        if (fresh.status === "converted" || fresh.converted_order_id) {
          const existing = findExistingOrder();
          if (!existing) throw new Error("CONVERSION_FAILED");
          return { created: false, existing };
        }
        if (fresh.status !== "accepted") throw new Error("QUOTE_NOT_ACCEPTED");
        const quoted = fresh.quoted_amount_cents;
        if (quoted === null || quoted <= 0) {
          throw new Error("QUOTE_AMOUNT_REQUIRED");
        }
        const shipping = estimateShippingFromSettings(settings, quoted);
        run(
          `INSERT INTO orders
            (id, number, status, payment_status, customer_name, phone, email, city, address, notes,
             payment_method, shipping_mode, shipping_cents, subtotal_cents, discount_cents, total_cents,
             currency, idempotency_key, access_token_hash, created_at, updated_at)
           VALUES (?, ?, 'new', 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          orderId,
          number,
          fresh.customer_name,
          fresh.phone,
          fresh.email,
          null,
          null,
          fresh.notes,
          "manual",
          shipping.mode,
          shipping.cents,
          quoted,
          0,
          quoted + shipping.cents,
          currency,
          `quote:${fresh.id}`,
          sha256(accessToken),
          now,
          now,
        );
        const product = fresh.product_id
          ? get<{ slug: string }>(
              "SELECT slug FROM products WHERE id = ?",
              fresh.product_id,
            )
          : undefined;
        run(
          `INSERT INTO order_items
            (id, order_id, product_id, product_slug, product_name, quantity, options_json,
             config_snapshot_json, public_pricing_json, internal_pricing_json, pricing_rule_id,
             pricing_rule_version, unit_price_cents, total_cents, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          crypto.randomUUID(),
          orderId,
          fresh.product_id,
          product?.slug ?? null,
          fresh.product_name,
          1,
          fresh.config_json,
          fresh.config_json,
          JSON.stringify({
            source: "quote",
            quoteNumber: fresh.number,
            quotedAmountCents: quoted,
          }),
          JSON.stringify({
            source: "quote",
            quoteNumber: fresh.number,
            quotedAmountCents: quoted,
          }),
          null,
          null,
          quoted,
          quoted,
          now,
        );
        run(
          `INSERT INTO order_status_history
            (id, order_id, from_status, status, note, internal_note, actor_id, created_at)
           VALUES (?, ?, NULL, 'new', ?, NULL, ?, ?)`,
          crypto.randomUUID(),
          orderId,
          `تم إنشاء الطلب من عرض السعر ${fresh.number}.`,
          actorId,
          now,
        );
        const updated = run(
          `UPDATE quote_requests
           SET status = 'converted', converted_order_id = ?, updated_at = ?
           WHERE id = ? AND status = 'accepted'`,
          orderId,
          now,
          fresh.id,
        );
        if (updated.changes !== 1) throw new Error("STATUS_CONFLICT");
        run(
          `INSERT INTO quote_status_history
            (id, quote_id, from_status, status, note, internal_note, actor_id, created_at)
           VALUES (?, ?, 'accepted', 'converted', ?, NULL, ?, ?)`,
          crypto.randomUUID(),
          fresh.id,
          `تم تحويل عرض السعر إلى طلب رقم ${number}.`,
          actorId,
          now,
        );
        return { created: true };
      });

      if (!result.created) {
        return {
          orderId: result.existing.id,
          number: result.existing.number,
          accessToken: existingToken(result.existing.id),
          created: false,
        };
      }
      created = true;
    } catch (error) {
      lastError = error;
      if (
        error instanceof Error &&
        error.message.includes("UNIQUE constraint failed") &&
        error.message.includes("orders.number")
      ) {
        continue;
      }
      if (
        error instanceof Error &&
        error.message.includes("UNIQUE constraint failed") &&
        error.message.includes("orders.idempotency_key")
      ) {
        const existing = findExistingOrder();
        if (existing) {
          // Another request won the race. Mark the quote converted at most
          // once, without duplicating the conversion history entry.
          const marked = run(
            `UPDATE quote_requests
             SET status = 'converted', converted_order_id = ?, updated_at = ?
             WHERE id = ? AND status = 'accepted'`,
            existing.id,
            nowIso(),
            quoteId,
          );
          if (marked.changes === 1) {
            run(
              `INSERT INTO quote_status_history
                (id, quote_id, from_status, status, note, internal_note, actor_id, created_at)
               VALUES (?, ?, 'accepted', 'converted', ?, NULL, ?, ?)`,
              crypto.randomUUID(),
              quoteId,
              `تم تحويل عرض السعر إلى طلب رقم ${existing.number}.`,
              actorId,
              nowIso(),
            );
          }
          return {
            orderId: existing.id,
            number: existing.number,
            accessToken: existingToken(existing.id),
            created: false,
          };
        }
      }
      break;
    }
  }

  if (!created) {
    throw lastError instanceof Error ? lastError : new Error("CONVERSION_FAILED");
  }
  return { orderId, number, accessToken, created: true };
}

export function addQuoteAttachment(input: {
  quoteId: string;
  originalName: string;
  storedName: string;
  mime: string;
  size: number;
  sha256: string;
}): void {
  run(
    `INSERT INTO attachments
      (id, quote_id, original_name, stored_name, mime, size, sha256, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    crypto.randomUUID(),
    input.quoteId,
    input.originalName,
    input.storedName,
    input.mime,
    input.size,
    input.sha256,
    nowIso(),
  );
}

export function listAttachments(
  filter: { orderId?: string; quoteId?: string },
): { id: string; original_name: string; stored_name: string; mime: string | null; size: number; created_at: string }[] {
  if (filter.orderId) {
    return all(
      "SELECT id, original_name, stored_name, mime, size, created_at FROM attachments WHERE order_id = ? ORDER BY created_at ASC",
      filter.orderId,
    );
  }
  if (filter.quoteId) {
    return all(
      "SELECT id, original_name, stored_name, mime, size, created_at FROM attachments WHERE quote_id = ? ORDER BY created_at ASC",
      filter.quoteId,
    );
  }
  return [];
}

export function getQuoteStats(): { total: number; newCount: number } {
  const total = Number(
    get<{ count: number }>("SELECT COUNT(*) AS count FROM quote_requests")
      ?.count ?? 0,
  );
  const newCount = Number(
    get<{ count: number }>(
      "SELECT COUNT(*) AS count FROM quote_requests WHERE status = 'new'",
    )?.count ?? 0,
  );
  return { total, newCount };
}

export function quoteWhatsAppMessage(quote: QuoteRow): string {
  return `مرحباً ${quote.customer_name}، بخصوص طلب عرض السعر ${quote.number} (${quote.product_name}).`;
}
