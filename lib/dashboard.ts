import { all, get } from "@/lib/db";
import { ORDER_STATUSES, type OrderStatus } from "@/lib/orders";
import { QUOTE_STATUSES, type QuoteStatus } from "@/lib/quotes";

/**
 * Dashboard aggregation for the admin area.
 *
 * All metrics are server-side SQL aggregates over the live tables. No
 * full-table reads are used for counting, and every value reflects the
 * current lifecycle states stored in the database.
 */

export type OrderCounts = Record<OrderStatus, number>;
export type QuoteCounts = Record<QuoteStatus, number>;

export type DashboardFinancials = {
  /**
   * Paid revenue: SUM(amount_cents) over CONFIRMED payment records only.
   * Never derived from order totals or accepted quotes.
   */
  paidRevenueCents: number;
  /** Number of confirmed payment records behind `paidRevenueCents`. */
  confirmedPaymentCount: number;
  /** Number of payment records in any status. 0 means no payment data exists. */
  paymentRecordCount: number;
  /**
   * Total face value (total_cents) of non-cancelled orders that are not
   * fully paid (pending or deposit_paid). This is order value, NOT revenue
   * and NOT the outstanding remainder: partial amounts cannot be known
   * without per-payment records.
   */
  unpaidOrderValueCents: number;
  /** Number of non-cancelled orders that are not fully paid. */
  unpaidOrderCount: number;
  /**
   * Total order value (total_cents) of completed orders. Order value only;
   * it is never presented as revenue.
   */
  completedOrderValueCents: number;
  /** Sum of quoted amounts for quotes in `accepted` status. Not revenue. */
  acceptedQuoteValueCents: number;
  /** Count of quotes in `accepted` status. */
  acceptedQuoteCount: number;
  /**
   * Sum of quoted amounts for quotes still in the pipeline
   * (`new` / `reviewing` / `quoted`) that already carry a price. Not revenue.
   */
  pendingQuoteValueCents: number;
  /** Distinct currencies present on orders (aggregates mix currencies). */
  orderCurrencies: string[];
};

export type DashboardMetrics = {
  orders: {
    total: number;
    byStatus: OrderCounts;
  };
  quotes: {
    total: number;
    byStatus: QuoteCounts;
    /** Quotes needing an admin decision: new + reviewing. */
    awaitingAdmin: number;
    /** Quotes with a sent price waiting on the customer: quoted. */
    awaitingCustomer: number;
    /** Accepted quotes (converted quotes are counted separately below). */
    accepted: number;
    /** Quotes converted into orders. */
    converted: number;
  };
  financials: DashboardFinancials;
};

function countBy<T extends string>(
  statuses: readonly T[],
  rows: { status: string; count: number }[],
): Record<T, number> {
  const counts = Object.fromEntries(
    statuses.map((status) => [status, 0]),
  ) as Record<T, number>;
  for (const row of rows) {
    if (Object.prototype.hasOwnProperty.call(counts, row.status)) {
      counts[row.status as T] = Number(row.count ?? 0);
    }
  }
  return counts;
}

function scalarSum(
  sql: string,
  ...params: (string | number | null)[]
): number {
  const row = get<{ total: number | null }>(sql, ...params);
  return Number(row?.total ?? 0);
}

export function getDashboardMetrics(): DashboardMetrics {
  const orderRows = all<{ status: string; count: number }>(
    "SELECT status, COUNT(*) AS count FROM orders GROUP BY status",
  );
  const orderByStatus = countBy(ORDER_STATUSES, orderRows);
  const ordersTotal = orderRows.reduce(
    (sum, row) => sum + Number(row.count ?? 0),
    0,
  );

  const quoteRows = all<{ status: string; count: number }>(
    "SELECT status, COUNT(*) AS count FROM quote_requests GROUP BY status",
  );
  const quoteByStatus = countBy(QUOTE_STATUSES, quoteRows);
  const quotesTotal = quoteRows.reduce(
    (sum, row) => sum + Number(row.count ?? 0),
    0,
  );

  // --- Financial classification (payment records are the only revenue) ---
  const confirmedPayments = get<{
    total: number | null;
    count: number;
  }>(
    `SELECT COALESCE(SUM(amount_cents), 0) AS total,
            COUNT(*) AS count
       FROM payments
      WHERE status = 'confirmed'`,
  );
  const paymentRows = get<{ count: number }>(
    "SELECT COUNT(*) AS count FROM payments",
  );

  const unpaid = get<{ total: number | null; count: number }>(
    `SELECT COALESCE(SUM(total_cents), 0) AS total,
            COUNT(*) AS count
       FROM orders
      WHERE status != 'cancelled'
        AND payment_status IN ('pending', 'deposit_paid')`,
  );

  const completedOrderValueCents = scalarSum(
    `SELECT COALESCE(SUM(total_cents), 0) AS total
       FROM orders
      WHERE status = 'completed'`,
  );

  const acceptedQuotes = get<{ total: number | null; count: number }>(
    `SELECT COALESCE(SUM(quoted_amount_cents), 0) AS total,
            COUNT(*) AS count
       FROM quote_requests
      WHERE status = 'accepted'
        AND quoted_amount_cents IS NOT NULL`,
  );

  const pendingQuoteValueCents = scalarSum(
    `SELECT COALESCE(SUM(quoted_amount_cents), 0) AS total
       FROM quote_requests
      WHERE status IN ('new', 'reviewing', 'quoted')
        AND quoted_amount_cents IS NOT NULL`,
  );

  const orderCurrencies = all<{ currency: string }>(
    "SELECT DISTINCT currency FROM orders ORDER BY currency ASC",
  ).map((row) => row.currency);

  return {
    orders: { total: ordersTotal, byStatus: orderByStatus },
    quotes: {
      total: quotesTotal,
      byStatus: quoteByStatus,
      awaitingAdmin: quoteByStatus.new + quoteByStatus.reviewing,
      awaitingCustomer: quoteByStatus.quoted,
      accepted: quoteByStatus.accepted,
      converted: quoteByStatus.converted,
    },
    financials: {
      paidRevenueCents: Number(confirmedPayments?.total ?? 0),
      confirmedPaymentCount: Number(confirmedPayments?.count ?? 0),
      paymentRecordCount: Number(paymentRows?.count ?? 0),
      unpaidOrderValueCents: Number(unpaid?.total ?? 0),
      unpaidOrderCount: Number(unpaid?.count ?? 0),
      completedOrderValueCents,
      acceptedQuoteValueCents: Number(acceptedQuotes?.total ?? 0),
      acceptedQuoteCount: Number(acceptedQuotes?.count ?? 0),
      pendingQuoteValueCents,
      orderCurrencies,
    },
  };
}

/**
 * One history event from either lifecycle timeline. Internal notes and
 * customer notes are intentionally NOT selected here: the merged feed shows
 * only event metadata, and detail pages remain the place for notes.
 */
export type ActivityEvent = {
  kind: "order" | "quote";
  id: string;
  number: string;
  from_status: string | null;
  status: string;
  actor_id: string | null;
  actor_name: string | null;
  actor_email: string | null;
  created_at: string;
};

export function listRecentActivity(limit = 20): ActivityEvent[] {
  const safeLimit = Math.min(Math.max(Math.trunc(limit) || 20, 1), 100);
  return all<ActivityEvent>(
    `SELECT kind, id, number, from_status, status, actor_id, actor_name,
            actor_email, created_at
       FROM (
         SELECT 'order' AS kind,
                h.id AS id,
                o.number AS number,
                h.from_status AS from_status,
                h.status AS status,
                h.actor_id AS actor_id,
                u.name AS actor_name,
                u.email AS actor_email,
                h.created_at AS created_at
           FROM order_status_history h
           JOIN orders o ON o.id = h.order_id
           LEFT JOIN users u ON u.id = h.actor_id
         UNION ALL
         SELECT 'quote' AS kind,
                h.id AS id,
                q.number AS number,
                h.from_status AS from_status,
                h.status AS status,
                h.actor_id AS actor_id,
                u.name AS actor_name,
                u.email AS actor_email,
                h.created_at AS created_at
           FROM quote_status_history h
           JOIN quote_requests q ON q.id = h.quote_id
           LEFT JOIN users u ON u.id = h.actor_id
       )
      ORDER BY created_at DESC, id DESC
      LIMIT ${safeLimit}`,
  );
}
