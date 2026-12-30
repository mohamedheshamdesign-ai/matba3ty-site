/** Products that turn on the home stage, in order. Each needs a live product
 * page and a studio clip that shows only that product. */
export const heroStage = [
  { slug: "business-cards", clip: "business-cards-loop", label: "كروت" },
  { slug: "printing-paper-bags", clip: "bags-loop", label: "شنط" },
  { slug: "printing-boxes", clip: "box-rotation", label: "علب" },
  { slug: "flyers", clip: "flyers-loop", label: "فلاير" },
  { slug: "printing-menus", clip: "menu-loop", label: "منيو" },
] as const;

/** One turning product and the price its own card shows. */
export interface HeroPiece {
  slug: (typeof heroStage)[number]["slug"];
  clip: string;
  label: string;
  name: string;
  /** Absent when the price is still to be confirmed on WhatsApp. */
  price?: { amount: number; basis: string };
}
