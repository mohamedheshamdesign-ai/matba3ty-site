import { describe, expect, it } from "vitest";
import { catalogFilter, oneTypoApart } from "../src/lib/discovery";
import { listingPage } from "../src/lib/listing";
import { publicCatalog } from "../src/lib/pricing";
import { cleanProductionState } from "../src/lib/production-initialization";

const catalog = publicCatalog(cleanProductionState().config);
const search = (q: string) => {
  const page = listingPage(catalog, { q, limit: 48 });
  return { ids: page.items.map((item) => item.id), total: page.total, suggestions: page.suggestions };
};
const CARDS = "business-cards", FLYERS = "flyers", BROCHURES = "printing-brochures";
const idOf = (id: string) =>
  [...catalog.products, ...catalog.inquiries].find((item) => item.id === id || item.id === `printing-${id}`)!.id;

// What people really type, and the product that has to be near the top.
const queries: [query: string, wanted: string, top: number, most: number][] = [
  ["كروت بزنس", CARDS, 1, 6], ["بزنس كارد", CARDS, 1, 6], ["بيزنس كارد", CARDS, 1, 6],
  ["بيزنس كارت", CARDS, 1, 6], ["كارت شخصي", CARDS, 3, 6], ["كروت شخصيه", CARDS, 1, 6],
  ["عايز كروت شخصية", CARDS, 1, 6], ["الكروت", CARDS, 1, 24], ["business card", CARDS, 1, 6],
  ["كارد", CARDS, 3, 24], ["بزنيس كارد", CARDS, 1, 6],
  ["بادج", "id-cards", 1, 3], ["باج", "id-cards", 1, 3], ["كارنيه", "id-cards", 1, 3], ["كارنيهات", "id-cards", 1, 3],
  ["مطويات", BROCHURES, 2, 10], ["مطوية", BROCHURES, 2, 10], ["بروشور", BROCHURES, 2, 10],
  ["برشور", BROCHURES, 2, 10], ["فلاير", FLYERS, 1, 10], ["فلايير", FLYERS, 1, 10], ["فلاير a5", FLYERS, 1, 10],
  ["كوباية", "printed-mugs", 2, 5], ["كوب", "printed-mugs", 2, 5], ["مج", "printed-mugs", 1, 5], ["mug", "printed-mugs", 2, 5],
  ["فلكس", "printing-flex", 1, 3], ["فليكس", "printing-flex", 1, 3], ["فيليكس", "printing-flex", 1, 3],
  ["رول اب", "printing-roll-up", 1, 3], ["رولاب", "printing-roll-up", 1, 3], ["roll up", "printing-roll-up", 1, 3],
  ["تيشرت", "printed-tshirts", 1, 4], ["تي شيرت", "printed-tshirts", 1, 4], ["تي شرت", "printed-tshirts", 1, 4],
  ["شنط", "printing-paper-bags", 6, 26], ["اكياس", "printing-paper-bags", 1, 26], ["كيس قماش", "tote-bags", 1, 3],
  ["استكير", "printing-stickers", 1, 24], ["ستيكرات", "printing-stickers", 1, 24], ["ليبل باركود", "barcode-labels", 1, 3],
  ["بانر", "printing-banners", 1, 15], ["بنر", "printing-banners", 1, 15], ["منيو", "printing-menus", 1, 6],
  ["نوت بوك", "printing-notebooks", 1, 8], ["كلندر", "printing-calendars", 1, 5], ["اجندة", "printing-notebooks", 1, 2],
  ["دعوة فرح", "wedding-invitations", 1, 3], ["ختم شركة", "rubber-stamps", 1, 3], ["روشته", "printing-prescriptions", 1, 2],
  ["شهادة تقدير", "certificates-printing", 1, 4], ["دروع", "award-shields", 1, 2], ["اقلام", "promotional-pens", 1, 3],
  ["طباعة صور", "photo-prints", 1, 8], ["علبه بيتزا", "pizza-boxes", 1, 2], ["بوكسات بيتزا", "pizza-boxes", 1, 2],
];

const FOOD_BOX = "food-boxes", SEAL = "sealing-stickers", THANKS = "thank-you";
describe("words for what goes in the box, and for the season", () => {
  it.each(["كحك", "كيك", "تورتة", "بسكوت", "حلويات", "الحلويات", "علب كحك", "علبة كيك", "بوكس حلويات", "علب للكحك"])(
    "«%s» leads to food boxes, then sealing stickers, then thank-you cards", (query) => {
      const { ids, total } = search(query);
      expect(ids[0]).toBe(FOOD_BOX);
      expect(ids.indexOf(SEAL)).toBeGreaterThan(0);
      expect(ids.indexOf(idOf(THANKS))).toBeGreaterThan(ids.indexOf(SEAL));
      expect(total).toBeLessThanOrEqual(8);
      expect(ids).not.toContain("custom-boxes-design");
    });

  it.each(["رمضان", "عيد", "العيد", "كروت رمضان", "عيد الفطر"])("«%s» leads to greeting cards, stickers, boxes, bags and gift tags", (query) => {
    const { ids } = search(query);
    const wanted = ["greeting-cards", SEAL, "printing-boxes", "printing-paper-bags", "gift-tags"].map((id) => ids.indexOf(id));
    expect(wanted[0]).toBe(0);
    if (!query.includes("كروت")) expect([...wanted].sort((a, b) => a - b)).toEqual(wanted);
    expect(wanted).not.toContain(-1);
  });

  it("puts what was named with the word first, and leaves a birthday alone", () => {
    expect(search("استيكر كحك").ids[0]).toBe(SEAL);
    expect(search("شنط رمضان").ids[0]).toBe("printing-paper-bags");
    expect(search("تيشيرت رمضان").ids[0]).toBe("printed-tshirts");
    expect(search("دعوة عيد ميلاد").ids[0]).toBe("event-invitations");
  });

  it.each(["علب", "علبة", "بوكس", "بوكسات", "كرتونة", "box"])("«%s» shows real boxes before their design and the stickers on them", (query) => {
    const { ids } = search(query);
    const boxes = catalog.inquiries.concat(catalog.products as never).filter((item) => /^(علب|علبة|كرتونة) /.test(item.name)).map((item) => item.id);
    const last = Math.max(...boxes.map((id) => ids.indexOf(id)));
    expect(boxes.length).toBeGreaterThanOrEqual(6);
    for (const id of boxes) expect(ids).toContain(id);
    for (const id of ["custom-boxes-design", SEAL, "light-box"]) if (ids.includes(id)) expect(ids.indexOf(id), id).toBeGreaterThan(last);
    expect(search("تصميم علب").ids[0]).toBe("custom-boxes-design");
  });
});

describe("search words people use", () => {
  it.each(queries)("«%s» finds %s in the first %i, at most %i results", (query, wanted, top, most) => {
    const { ids, total } = search(query);
    expect(ids.slice(0, top)).toContain(idOf(wanted));
    expect(total).toBeLessThanOrEqual(most);
  });

  it("does not read a word inside another word", () => {
    expect(search("كوب").ids).not.toContain("tickets-vouchers");
    expect(search("منيو").ids).not.toContain("metal-signs");
    expect(search("بانر").ids).not.toContain("logo-design");
    expect(search("استيكر").ids).not.toContain("perfect-bound-books");
  });

  it("keeps the quantity strict and shows results while the word is being typed", () => {
    for (const item of listingPage(catalog, { q: "كروت 1000", limit: 48 }).items)
      expect(item.quantities).toContain(1000);
    expect(search("فلاي").ids[0]).toBe(FLYERS);
    expect(search("استي").ids).toContain("printing-stickers");
  });

  it("answers inside a chosen category with the same meaning", () => {
    const page = listingPage(catalog, { q: "بادج", category: "cards" });
    expect(page.items.map((item) => item.id)).toEqual(["id-cards"]);
  });

  it("offers six known products when nothing matches, and only then", () => {
    const nothing = search("زرافة");
    expect(nothing.total).toBe(0);
    expect(nothing.suggestions).toHaveLength(6);
    expect(search("منيو").suggestions).toBeUndefined();
    expect(listingPage(catalog, {}).suggestions).toBeUndefined();
  });

  it("accepts any typed symbol without an error", () => {
    for (const query of ["(", "كروت (", "*", "a+b", "[", "\\", "؟"]) expect(() => search(query)).not.toThrow();
    const item = catalog.inquiries[0] ?? catalog.products[0];
    expect(catalogFilter("???")(item)).toBe(true);
  });

  it("counts one typo as one letter added, missing, changed or swapped", () => {
    for (const [a, b] of [["بزنيس", "بزنس"], ["استكير", "استيكر"], ["برشور", "بروشور"], ["فلاير", "فلايز"]])
      expect(oneTypoApart(a, b)).toBe(true);
    for (const [a, b] of [["كروت", "شنط"], ["بانر", "منيو"], ["استيكر", "ستيكرات"]])
      expect(oneTypoApart(a, b)).toBe(false);
  });
});
