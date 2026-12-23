// Seeded launch prices (owner-directed 2026-12-18: "price everything even
// if approximate, I will adjust"). Source: Egyptian market anchors +
// Print Calc cost logic documented in the pricing-inputs report; NOT the
// owner's old EasyOrders prices (that store could not be extracted).
// Every seeded price is stored marked seeded ("أسعار مبدئية للمراجعة" in
// the dashboard), and seeding runs once behind launchPricesSeeded, so an
// owner edit is never overwritten by a re-seed.
//
// Business cards and flyers were re-priced to the Egyptian market average
// and approved by the owner on 2026-12-22 (cards up, flyers down); the
// one-time marketPrices20261222Applied migration carries those two tables
// into already-stored configs without touching owner edits.
// Detailed products: total per combination in EGP for quantities
// 100 / 200 / 500 / 1000, one side and (where applicable) two sides.
// Quote products: a "يبدأ من" starting price with its unit.
import { vistaprintProductSeeds } from "./vistaprint-catalog";

export interface SeededCombinationPrices {
  oneSide: [number, number, number, number];
  twoSides?: [number, number, number, number];
}

export const seededQuantities = [100, 200, 500, 1000] as const;

export const seededCombinationPrices: Record<string, SeededCombinationPrices> = {
  "printing-business-cards": { oneSide: [200, 280, 450, 630], twoSides: [240, 336, 540, 756] },
  "business-cards": { oneSide: [200, 280, 450, 630], twoSides: [240, 336, 540, 756] },
  "printing-flyers": { oneSide: [250, 380, 700, 1080], twoSides: [300, 456, 840, 1296] },
  flyers: { oneSide: [250, 380, 700, 1080], twoSides: [300, 456, 840, 1296] },
  "thank-you-cards": { oneSide: [200, 300, 500, 750], twoSides: [250, 380, 620, 900] },
  "thank-you": { oneSide: [200, 300, 500, 750], twoSides: [250, 380, 620, 900] },
  "appointment-cards": { oneSide: [150, 200, 300, 450], twoSides: [180, 250, 380, 550] },
  appointment: { oneSide: [150, 200, 300, 450], twoSides: [180, 250, 380, 550] },
  "printing-letterheads": { oneSide: [300, 450, 800, 1200], twoSides: [380, 580, 1000, 1500] },
  "printing-stickers": { oneSide: [200, 300, 500, 750] },
  "notebook-covers-printing": { oneSide: [400, 600, 1100, 1800], twoSides: [500, 750, 1400, 2200] },
  "educational-notes-printing": { oneSide: [350, 550, 1000, 1600], twoSides: [450, 700, 1300, 2000] },
  "printing-presentation-folders": { oneSide: [800, 1300, 3000, 5000], twoSides: [1000, 1600, 3600, 6000] },
  "certificates-printing": { oneSide: [400, 650, 1200, 2000], twoSides: [500, 800, 1500, 2400] },
  // Unit = one pad of 50 sheets.
  "printing-prescriptions": { oneSide: [4500, 8000, 17500, 30000], twoSides: [5000, 9000, 19500, 33000] },
  "printing-menus": { oneSide: [1000, 1800, 4000, 7000], twoSides: [1300, 2400, 5200, 9000] },
  // Unit = one wall/desk calendar.
  "printing-calendars": { oneSide: [6000, 10000, 20000, 30000] },
  // Unit = one A5 notebook.
  "printing-notebooks": { oneSide: [12000, 22000, 47500, 80000] },
  "printing-invitations": { oneSide: [500, 800, 1500, 2500], twoSides: [650, 1000, 1900, 3200] },
  "printing-brochures": { oneSide: [600, 900, 1800, 3000], twoSides: [750, 1150, 2300, 3800] },
  "printing-posters": { oneSide: [1500, 2500, 5000, 8000], twoSides: [1800, 3000, 6000, 9500] },
  "printing-envelopes": { oneSide: [400, 650, 1300, 2200], twoSides: [500, 800, 1600, 2700] },
  // Unit = one carbon invoice book.
  "invoice-books": { oneSide: [4500, 8000, 17500, 30000] },
  "id-cards": { oneSide: [3500, 6400, 14000, 25000], twoSides: [4000, 7200, 16000, 28000] },
  "printing-lanyards": { oneSide: [4000, 7000, 15000, 25000] },
  "mouse-pads": { oneSide: [9000, 16000, 35000, 60000] },
  "event-wristbands": { oneSide: [1500, 2600, 5500, 9000] },
};

// Vistaprint-catalog expansion tables (same preliminary-seed rules).
for (const seed of vistaprintProductSeeds) {
  if (seed.combination)
    seededCombinationPrices[seed.id] = {
      oneSide: seed.combination.oneSide as [number, number, number, number],
      ...(seed.combination.twoSides
        ? { twoSides: seed.combination.twoSides as [number, number, number, number] }
        : {}),
    };
}

export const seededStartingPrices: Record<string, { price: number; unit: string }> = {
  "rubber-stamps": { price: 350, unit: "للختم الواحد" },
  "logo-design": { price: 3000, unit: "للوجو" },
  "print-design": { price: 500, unit: "للتصميم الواحد" },
  "custom-boxes-design": { price: 1500, unit: "للتصميم الواحد" },
  "printing-canvas": { price: 450, unit: "للقطعة مقاس متوسط" },
  "printing-seethrough": { price: 200, unit: "للمتر" },
  "printing-banners": { price: 100, unit: "للمتر" },
  "printing-flex": { price: 200, unit: "للمتر" },
  "printing-vinyl": { price: 120, unit: "للمتر" },
  "visual-identity": { price: 10000, unit: "للهوية الكاملة" },
  "facebook-design": { price: 250, unit: "للتصميم الواحد" },
  "instagram-design": { price: 250, unit: "للتصميم الواحد" },
  "catalogue-design": { price: 2500, unit: "حسب عدد الصفحات" },
  "bag-design": { price: 1000, unit: "للتصميم الواحد" },
  "printing-roll-up": { price: 1250, unit: "للوحدة 80×200 سم" },
  "printing-paper-bags": { price: 12, unit: "للكيس عند كميات كبيرة" },
  "printing-boxes": { price: 12, unit: "للعلبة عند كميات كبيرة" },
  "tote-bags": { price: 85, unit: "للقطعة" },
  "x-banner": { price: 850, unit: "للوحدة" },
  "light-box": { price: 3500, unit: "للوحدة" },
  "pop-up-stand": { price: 10500, unit: "للوحدة" },
  "pizza-boxes": { price: 16, unit: "للعلبة عند كميات كبيرة" },
  uniforms: { price: 300, unit: "للقطعة" },
};

for (const seed of vistaprintProductSeeds) {
  if (seed.starting) seededStartingPrices[seed.id] = seed.starting;
}

/** Flat seeded additions for choices outside the sides x quantity matrix
 * (paper upgrade / cellophane), so a detailed price can always display.
 * The owner adjusts them per product in the dashboard. */
export const seededChoiceDeltas: Record<string, Record<string, string>> = {
  "paper-type": {
    "paper-80": "0",
    "paper-100": "0",
    "paper-130": "50",
    "paper-coated": "75",
  },
  protection: {
    "no-lamination": "0",
    "matte-lamination": "75",
    "gloss-lamination": "75",
  },
};

/** Sensible automatic-pricing starting inputs per detailed product
 * (typical size in mm + a master paper to link). The owner edits them in
 * the dashboard; the worked example uses the fallback sheet price until
 * the linked master paper is priced. */
export const seededAutoPricing: Record<
  string,
  { itemW: number; itemH: number; sheetW?: number; sheetH?: number; paperId?: string; paperSheetPrice?: string }
> = {
  "printing-business-cards": { itemW: 90, itemH: 50, paperId: "kwshyh-slym-300", paperSheetPrice: "22" },
  "business-cards": { itemW: 90, itemH: 50, paperId: "kwshyh-slym-300", paperSheetPrice: "22" },
  "printing-flyers": { itemW: 148, itemH: 210, paperId: "kwshyh-slym-150", paperSheetPrice: "12" },
  flyers: { itemW: 148, itemH: 210, paperId: "kwshyh-slym-150", paperSheetPrice: "12" },
  "thank-you-cards": { itemW: 100, itemH: 70, paperId: "kwshyh-slym-300", paperSheetPrice: "22" },
  "thank-you": { itemW: 100, itemH: 70, paperId: "kwshyh-slym-300", paperSheetPrice: "22" },
  "appointment-cards": { itemW: 90, itemH: 50, paperId: "kwshyh-slym-300", paperSheetPrice: "22" },
  appointment: { itemW: 90, itemH: 50, paperId: "kwshyh-slym-300", paperSheetPrice: "22" },
  "printing-letterheads": { itemW: 210, itemH: 297, sheetW: 500, sheetH: 700, paperId: "tba-slym-100", paperSheetPrice: "8" },
  "printing-stickers": { itemW: 50, itemH: 50, paperSheetPrice: "15" },
  "notebook-covers-printing": { itemW: 210, itemH: 297, sheetW: 500, sheetH: 700, paperId: "kwshyh-slym-250", paperSheetPrice: "18" },
  "educational-notes-printing": { itemW: 210, itemH: 297, sheetW: 500, sheetH: 700, paperId: "tba-slym-80", paperSheetPrice: "6" },
  "printing-presentation-folders": { itemW: 220, itemH: 310, sheetW: 500, sheetH: 700, paperId: "kwshyh-slym-300", paperSheetPrice: "22" },
  "certificates-printing": { itemW: 297, itemH: 210, sheetW: 500, sheetH: 700, paperId: "kwshyh-slym-300", paperSheetPrice: "22" },
  "printing-prescriptions": { itemW: 148, itemH: 210, paperId: "tba-slym-80", paperSheetPrice: "6" },
  "printing-menus": { itemW: 210, itemH: 297, sheetW: 500, sheetH: 700, paperId: "kwshyh-slym-300", paperSheetPrice: "22" },
  "printing-calendars": { itemW: 210, itemH: 297, sheetW: 500, sheetH: 700, paperId: "kwshyh-slym-250", paperSheetPrice: "18" },
  "printing-notebooks": { itemW: 148, itemH: 210, paperId: "kwshyh-slym-300", paperSheetPrice: "22" },
  "printing-invitations": { itemW: 120, itemH: 170, paperId: "kwshyh-slym-300", paperSheetPrice: "22" },
  "printing-brochures": { itemW: 297, itemH: 210, sheetW: 500, sheetH: 700, paperId: "kwshyh-slym-150", paperSheetPrice: "12" },
  "printing-posters": { itemW: 297, itemH: 420, sheetW: 500, sheetH: 700, paperId: "kwshyh-slym-150", paperSheetPrice: "12" },
  "printing-envelopes": { itemW: 220, itemH: 110, sheetW: 500, sheetH: 700, paperId: "tba-slym-100", paperSheetPrice: "8" },
  "invoice-books": { itemW: 148, itemH: 210, paperId: "tba-slym-80", paperSheetPrice: "6" },
  "id-cards": { itemW: 86, itemH: 54, paperSheetPrice: "25" },
  "printing-lanyards": { itemW: 20, itemH: 900, sheetW: 500, sheetH: 1000, paperSheetPrice: "30" },
  "mouse-pads": { itemW: 220, itemH: 180, sheetW: 500, sheetH: 700, paperSheetPrice: "40" },
  "event-wristbands": { itemW: 250, itemH: 25, sheetW: 500, sheetH: 700, paperSheetPrice: "20" },
};

for (const seed of vistaprintProductSeeds) {
  if (seed.saleMode === "detailed") seededAutoPricing[seed.id] = seed.autoPricing;
}
