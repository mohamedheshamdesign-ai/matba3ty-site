// Every dashboard section and record has its own address under /admin, so
// back, refresh and "open in a new tab" work. The address only names a place;
// the server still decides what this account may read.

const names = {
  overview: "", leads: "leads", orders: "orders", quotations: "quotes", production: "production", pos: "new",
  customers: "customers", products: "products", prices: "prices", simulator: "calculator",
  choiceGroups: "choices", categories: "categories", storefront: "home", work: "work", reviews: "reviews", starters: "starters", offers: "offers",
  money: "money", stock: "stock", reports: "sales", setup: "settings", settings: "shop",
  shipping: "shipping", discounts: "coupons", ads: "ads", alerts: "alerts", staff: "team", papers: "papers",
  finishing: "finishing", sizes: "sizes", machines: "machines", priceTables: "price-tables",
  history: "price-changes", audit: "activity", security: "account",
} as const;
export type AdminTab = keyof typeof names;
/** Sections where one record has an address: its own number, code or id. */
const withRecord = ["leads", "orders", "quotations", "products"];
const tabs = new Map<string, AdminTab>(Object.entries(names).map(([tab, name]) => [name, tab as AdminTab]));

export interface AdminPlace { tab: AdminTab; record?: string }

/** Customer names and phones never go into an address. */
const safeRecord = /^[A-Za-z0-9][A-Za-z0-9-]{0,99}$/;

export function adminPath({ tab, record }: AdminPlace): string {
  const name = names[tab];
  const own = record && withRecord.includes(tab) && safeRecord.test(record) ? `/${record}` : "";
  return name ? `/admin/${name}${own}` : "/admin";
}

/** Reads an address back; nothing for one the dashboard never makes. */
export function readAdminPath(pathname: string): AdminPlace | undefined {
  const [root, name = "", record, ...more] = pathname.split("/").filter(Boolean);
  const tab = root === "admin" && !more.length ? tabs.get(name) : undefined;
  if (!tab) return;
  if (!record) return { tab };
  return withRecord.includes(tab) && safeRecord.test(record) ? { tab, record } : undefined;
}
