import type { ShopConfig } from "./schema";

// «إنت بتبدأ إيه؟» above the products: what somebody opening for the first
// time needs, in order. The lists are the owner's to change in the dashboard.
export interface Starter {
  id: string;
  name: string;
  /** One line under the name. */
  note: string;
  visible: boolean;
  /** Needed first, in order. */
  first: string[];
  /** Can wait, in order. */
  later: string[];
}
/** Fewer than this is not a list worth opening; more is a catalogue again. */
export const STARTER_MIN = 3;
export const STARTER_MAX = 8;

export const defaultStarters: Starter[] = [
  {
    id: "sweets",
    name: "حلويات من البيت",
    note: "علبة سادة وعليها استيكر باسمك كفاية في الأول، والعلبة المطبوعة تيجي بعدين.",
    visible: true,
    first: ["sealing-stickers", "thank-you", "barcode-labels"],
    later: ["food-boxes", "takeaway-bags", "gift-tags"],
  },
  {
    id: "cafe",
    name: "كافيه أو مطعم جديد",
    note: "المنيو الأول، وبعده اللي بيخرج مع الأوردر.",
    visible: true,
    first: ["printing-menus", "printing-stickers", "takeaway-bags", "paper-cups"],
    later: ["food-boxes", "loyalty-cards", "qr-menu-stands", "flyers"],
  },
  {
    id: "shop",
    name: "محل أو عيادة جديدة",
    note: "الناس تعرفك من برّه، ومعاها كارت، والورق اللي هتكتب عليه كل يوم.",
    visible: true,
    first: ["business-cards", "window-stickers", "printing-prescriptions", "rubber-stamps"],
    later: ["appointment", "printing-paper-bags", "invoice-books", "flyers"],
  },
];

export const starterPath = (id: string) => `/products?start=${id}`;

/** What is still missing before a list is shown; empty when it is ready. */
export function starterMissing(starter: Starter, shown: ReadonlySet<string>): string {
  if (!starter.name) return "اكتب الاسم";
  const ready = [...starter.first, ...starter.later].filter((id) => shown.has(id)).length;
  return ready < STARTER_MIN ? `محتاج ${STARTER_MIN} منتجات ظاهرة على الأقل` : "";
}

/** The lists a visitor can open: products the shop shows today, each once. */
export function publicStarters(config: Pick<ShopConfig, "starters">, shown: ReadonlySet<string>): Omit<Starter, "visible">[] {
  return (config.starters ?? []).filter((starter) => starter.visible && !starterMissing(starter, shown)).map(({ id, name, note, ...lists }) => {
    const first = [...new Set(lists.first)].filter((item) => shown.has(item)).slice(0, STARTER_MAX);
    const later = [...new Set(lists.later)].filter((item) => shown.has(item) && !first.includes(item)).slice(0, STARTER_MAX - first.length);
    return { id, name, note, first, later };
  });
}
