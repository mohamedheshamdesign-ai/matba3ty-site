import type { OrderStatus } from "./schema";

// The one place that names an order's stage: the dashboard, the board, the
// tracking page and the messages all read it from here.

/** Who pays for delivery, or whether the customer comes for the order. */
export const deliveryWays = {
  shop: "على المطبعة (داخل في السعر)",
  paid: "على العميل، وبيتحسب في الطلب",
  courier: "على العميل، وبيدفعه للمندوب",
  pickup: "هيستلم من المطبعة",
} as const;
export type DeliveryWay = keyof typeof deliveryWays;

export const designStates = {
  received: "وصلنا التصميم",
  waiting: "مستنيينه من العميل",
  ours: "إحنا اللي هنصممه",
} as const;
export type DesignState = keyof typeof designStates;

export const statusLabels: Record<OrderStatus, string> = {
  new: "طلب جديد",
  design_review: "مراجعة التصميم",
  approved: "التصميم معتمد",
  production: "في الطباعة",
  ready: "جاهز للتسليم",
  shipped: "خرج للعميل",
  delivered: "تم التسليم",
  cancelled: "ملغي",
};

type Staged = { status: OrderStatus; delivery?: DeliveryWay };
const isPickup = (order: { delivery?: DeliveryWay }) => order.delivery === "pickup";

/** The stage as staff and the customer both read it. */
export function statusName(order: Staged): string {
  return order.status === "ready" && isPickup(order) ? "جاهز للاستلام" : statusLabels[order.status];
}

/** Every move the shop allows. An order the customer collects never «goes out». */
export function nextStatuses(order: Staged): OrderStatus[] {
  const next: Record<OrderStatus, OrderStatus[]> = {
    new: ["design_review", "cancelled"],
    design_review: ["approved", "cancelled"],
    approved: ["production", "cancelled"],
    production: ["ready"],
    ready: [isPickup(order) ? "delivered" : "shipped"],
    shipped: ["delivered"],
    delivered: [],
    cancelled: [],
  };
  return next[order.status];
}

/** What the button that makes the move says. */
export function moveName(status: OrderStatus, order: { delivery?: DeliveryWay }): string {
  const names: Record<OrderStatus, string> = {
    new: "رجّعه جديد",
    design_review: "ابدأ مراجعة التصميم",
    approved: "التصميم معتمد",
    production: "ابدأ الطباعة",
    ready: isPickup(order) ? "خلص، جاهز للاستلام" : "خلص، جاهز للتسليم",
    shipped: "خرج للعميل",
    delivered: isPickup(order) ? "العميل استلمه" : "اتسلّم للعميل",
    cancelled: "إلغاء الطلب",
  };
  return names[status];
}

/** The same stage said to the customer in a full sentence. */
export function customerStatus(order: Staged): string {
  const words: Record<OrderStatus, string> = {
    new: "استلمنا طلبك",
    design_review: "بنراجع تصميمك",
    approved: "التصميم معتمد، وهنبدأ الطباعة",
    production: "طلبك في الطباعة دلوقتي",
    ready: isPickup(order) ? "طلبك جاهز للاستلام" : "طلبك جاهز للتسليم",
    shipped: "طلبك خرج للعنوان بتاعك",
    delivered: "طلبك اتسلّم",
    cancelled: "الطلب اتلغى",
  };
  return words[order.status];
}
