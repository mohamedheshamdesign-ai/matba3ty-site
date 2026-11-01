import crypto from "node:crypto";
import { all, get, nowIso, run, transaction } from "@/lib/db";
import { randomToken, sha256 } from "@/lib/secrets";

export const QUOTE_STATUSES = [
  "new",
  "reviewing",
  "quoted",
  "accepted",
  "rejected",
  "converted",
] as const;

export type QuoteStatus = (typeof QUOTE_STATUSES)[number];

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
  const number = makeQuoteNumber();
  const now = nowIso();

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

export function listQuotes(options: {
  status?: string;
  query?: string;
  limit?: number;
} = {}): QuoteRow[] {
  const where: string[] = [];
  const params: (string | number)[] = [];
  if (options.status) {
    where.push("status = ?");
    params.push(options.status);
  }
  if (options.query) {
    where.push("(number LIKE ? OR customer_name LIKE ? OR phone LIKE ? OR product_name LIKE ?)");
    const like = `%${options.query}%`;
    params.push(like, like, like, like);
  }
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 200);
  return all<QuoteRow>(
    `SELECT * FROM quote_requests ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
     ORDER BY created_at DESC LIMIT ${limit}`,
    ...params,
  );
}

export function updateQuote(input: {
  id: string;
  status: QuoteStatus;
  quotedAmountCents?: number | null;
  adminResponse?: string | null;
  actorId: string | null;
}): void {
  if (!QUOTE_STATUSES.includes(input.status)) throw new Error("INVALID_STATUS");
  transaction(() => {
    run(
      `UPDATE quote_requests
       SET status = ?, quoted_amount_cents = ?, admin_response = ?, updated_at = ?
       WHERE id = ?`,
      input.status,
      input.quotedAmountCents ?? null,
      input.adminResponse?.trim() || null,
      nowIso(),
      input.id,
    );
  });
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
