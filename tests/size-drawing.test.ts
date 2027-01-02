import { describe, expect, test } from "vitest";
import { publicCatalog } from "../src/lib/pricing";
import { cleanProductionState } from "../src/lib/production-initialization";
import { productSchema } from "../src/lib/schema";
import { BESIDES, besideOf, type BesideKind, customBeside, drawPrintSize, readPrintSize, sizeReader } from "../src/lib/size-guide";

const read = sizeReader([]);
const sides = (text: string, reader = read) => { const size = reader(text); return size && [size.width, size.height, ...(size.depth ? [size.depth] : [])]; };

describe("a size is drawn however it is written", () => {
  test.each([
    ["5*7", [5, 7]], ["5X7 cm", [5, 7]], ["٥ في ٧ سم", [5, 7]], ["٥٠×٧٠", [50, 70]], ["14,8 × 21 سم", [14.8, 21]], ["14٫8×21سم", [14.8, 21]],
    ["1م×2م", [100, 200]], ["1 متر × 50 سم", [100, 50]], ["90×50 مم", [9, 5]], ["85 * 200 سنتي", [85, 200]], ["4x6 بوصة", [10.16, 15.24]],
    ["عرض 50 سم وطول 70 سم", [50, 70]], ["طول 70 عرض 50", [50, 70]], ["عرض 50 × ارتفاع 70 سم", [50, 70]], ["مربع 10 سم", [10, 10]],
    ["A4", [21, 29.7]], ["A4 بالعرض", [29.7, 21]], ["نص A4", [14.85, 21]], ["تلت A4", [9.9, 21]], ["DL", [11, 22]],
    // Numbers win over the name: the shop's A6 is its own size.
    ["15 x 10 · A6", [15, 10]], ["A6 (15 × 10 سم)", [15, 10]],
  ])("%s", (text, expected) => expect(sides(text)).toEqual(expected));
  test.each(["مقاس تاني", "XL", "مقاس M", "وسط", "0 × 5", "11 oz", ""])("«%s» is not a measurement", (text) => expect(read(text)).toBeNull());
  test("a circle is a circle, and rounded corners are not", () => {
    for (const text of ["قطر 5 سم", "دايرة 5", "5×5 سم دائري"]) expect(read(text), text).toMatchObject({ width: 5, height: 5, round: true });
    expect(read("5×5 سم حواف دائرية")!.round).toBeUndefined();
  });
  test("a box has its height last, and a bag its side", () => {
    expect(sides("20 × 15 × 10 سم")).toEqual([20, 10, 15]);
    expect(sides("25 × 35 × 10 سم", sizeReader([], "printing-paper-bags"))).toEqual([25, 35, 10]);
  });
  test("a bare size takes the unit of its neighbours, and metres on a banner", () => {
    expect(sizeReader(["3 × 2 متر", "4×2"])("4×2")!.text).toBe("4 × 2 متر");
    expect(sizeReader(["3×2"], "shop-printing-banners")("3×2")!.text).toBe("3 × 2 متر");
    expect(sizeReader(["5×5"], "shop-printing-stickers")("5×5")!.text).toBe("5 × 5 سم");
    // «3×2 سم» says so itself, on a banner too.
    expect(sizeReader(["3×2 سم"], "shop-printing-banners")("3×2 سم")!.width).toBe(3);
  });
  test("text that is not about a size needs its unit", () => {
    for (const text of ["100 × 2", "A4 80 جرام", "2 × 3 مرات"]) expect(readPrintSize(text), text).toBeNull();
  });
});

describe("what stands beside the size", () => {
  const banner = read("3 × 1 متر")!, card = read("9 × 5 سم")!;
  test("the usual one until the owner picks another", () => {
    expect(besideOf(banner).kind).toBe("person");
    expect(besideOf(card).kind).toBe("card");
    expect(besideOf(banner, { kind: "door" })).toMatchObject({ kind: "door", width: 90, height: 210 });
    expect(besideOf(banner, { kind: "custom", name: "كنبة", size: "200 × 90 سم" })).toMatchObject({ label: "كنبة", width: 200, height: 90 });
  });
  test("an unfinished one, or one too far in size to see, gives the usual one", () => {
    for (const choice of [{ kind: "custom" as const }, { kind: "custom" as const, name: "كنبة", size: "كبيرة" }]) {
      expect(customBeside(choice)).toBeNull();
      expect(besideOf(card, choice).kind).toBe("card");
    }
    expect(besideOf(card, { kind: "car" }).kind).toBe("card");
    expect(besideOf(banner, { kind: "coin" }).kind).toBe("person");
  });
  test("every thing shares the print's scale and fits the box", () => {
    for (const kind of Object.keys(BESIDES) as Exclude<BesideKind, "custom">[]) for (const text of ["5×5 سم", "30×20×15 سم", "3×1 متر"]) {
      const size = read(text)!, { scale, print, lean, other } = drawPrintSize(size, undefined, BESIDES[kind]);
      expect(other.width / BESIDES[kind].width).toBeCloseTo(scale);
      expect(print.width / size.width).toBeCloseTo(scale);
      expect(print.width + lean.x + other.width + 28).toBeLessThanOrEqual(300.001);
      expect(Math.max(print.height + lean.y, other.height)).toBeLessThanOrEqual(150.001);
    }
  });
  test("is kept with the product and reaches the shop; older products need none", () => {
    const { config } = cleanProductionState();
    const product = config.products.find((item) => item.active || item.inquiries)!;
    expect(product.sizeBeside).toBeUndefined();
    Object.assign(product, productSchema.parse({ ...product, sizeBeside: { kind: "custom", name: "كتاب", size: "20×28" } }));
    const catalog = publicCatalog(config);
    expect([...catalog.products, ...catalog.inquiries].find((item) => item.id === product.id)!.sizeBeside).toEqual({ kind: "custom", name: "كتاب", size: "20×28" });
    expect(productSchema.safeParse({ ...product, sizeBeside: { kind: "moon" } }).success).toBe(false);
  });
});
