import { existsSync, readdirSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, test, vi } from "vitest";
import { cutShare } from "../src/lib/cover-fit";
import { heroStage } from "../src/lib/hero-stage";
import { LAUNCH_PRODUCT_IDS } from "../src/lib/launch-products";
import { cardItem, homeSlice } from "../src/lib/listing";
import { startingPriceInfo } from "../src/lib/discovery";
import { publicCatalog } from "../src/lib/pricing";
import { bundledProductImages, wrongThirdPictures } from "../src/lib/product-image";
import { clipSubjects } from "../src/lib/product-video";
import { cleanProductionState } from "../src/lib/production-initialization";
import { productSchema } from "../src/lib/schema";
import { drawPrintSize, readPrintSize } from "../src/lib/size-guide";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const catalog = () => publicCatalog(cleanProductionState().config);

describe("pictures weigh what their place needs", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });
  const sources = async (id: string, env: Record<string, string> = {}) => {
    for (const [name, value] of Object.entries({ NEXT_PUBLIC_MEDIA_VERSION: "", NEXT_PUBLIC_MEDIA_BASE_URL: "", ...env })) vi.stubEnv(name, value);
    vi.resetModules();
    return (await import("../src/lib/product-image")).imageSources(id);
  };

  test("a bundled picture offers 320, 640 and 1200 with the version in the address", async () => {
    expect(await sources("flyers-printing-egypt-main", { NEXT_PUBLIC_MEDIA_VERSION: "abc" })).toEqual({
      src: "/shop/flyers-printing-egypt-main.webp?v=abc",
      srcSet: "/shop/w320/flyers-printing-egypt-main.webp?v=abc 320w, /shop/w640/flyers-printing-egypt-main.webp?v=abc 640w, /shop/flyers-printing-egypt-main.webp?v=abc 1200w",
    });
  });
  test("an owner upload uses the sizes its own route makes", async () => {
    const { srcSet } = await sources("my-photo-1", { NEXT_PUBLIC_MEDIA_VERSION: "abc" });
    expect(srcSet).toBe("/api/v1/media/my-photo-1.webp?w=400 400w, /api/v1/media/my-photo-1.webp?w=800 800w, /api/v1/media/my-photo-1.webp?w=1200 1200w");
  });
  test("another media host is only asked for the originals, and no picture asks for nothing", async () => {
    expect(await sources("flyers-printing-egypt-main", { NEXT_PUBLIC_MEDIA_BASE_URL: "https://media.example" }))
      .toEqual({ src: "https://media.example/shop/flyers-printing-egypt-main.webp" });
    expect(await sources("")).toEqual({ src: "" });
  });
  test("the build makes both small copies of every picture and one version", () => {
    const script = read("scripts/decode-product-images.mjs");
    expect(script).toContain("[320, 640]");
    expect(script).toContain("version.txt");
    if (!existsSync("public/shop/w320")) return; // made by predev and prebuild
    const originals = readdirSync("public/shop").filter((name) => name.endsWith(".webp"));
    for (const folder of ["w320", "w640"]) expect(readdirSync(`public/shop/${folder}`)).toEqual(expect.arrayContaining(originals));
    expect(read("public/shop/version.txt")).toMatch(/^[0-9a-f]{10}$/);
  });
  test("only an address with this build's version is kept for a year", async () => {
    const version = read("public/shop/version.txt").trim();
    const { default: config } = await import("../next.config");
    const rules = (await config.headers!()).filter(({ source }) => source === "/shop/:path*");
    expect(rules.map(({ has, headers }) => [has, headers[0].value])).toEqual([
      [undefined, "public, max-age=86400, stale-while-revalidate=604800"],
      [[{ type: "query", key: "v", value: version }], "public, max-age=31536000, immutable"],
    ]);
  });
});

describe("a small copy of an uploaded picture", () => {
  test("is made once, at the sizes the shop asks for, and never bigger than the original", async () => {
    const { default: sharp } = await import("sharp");
    const { smallPicture } = await import("../src/lib/small-picture");
    const picture = Buffer.from(await sharp({ create: { width: 900, height: 600, channels: 3, background: "#172039" } }).webp().toBuffer());
    const item = { id: "media-" + "a".repeat(64), width: 900 };
    const small = await smallPicture(item, picture, 400);
    expect((await sharp(small).metadata()).width).toBe(400);
    expect(await smallPicture(item, picture, 400)).toBe(small);
    expect(await smallPicture({ ...item, id: "media-" + "b".repeat(64) }, picture, 400)).not.toBe(small);
    for (const width of [0, 401, 1200, Number.NaN]) expect(await smallPicture(item, picture, width)).toBe(picture);
  });
});

describe("size drawn to scale", () => {
  test("reads the sizes the shop writes, width first", () => {
    expect(readPrintSize("80 × 200 سم")).toEqual({ width: 80, height: 200, text: "80 × 200 سم", beside: "person" });
    expect(readPrintSize("3 × 1 متر")).toEqual({ width: 300, height: 100, text: "3 × 1 متر", beside: "person" });
    expect(readPrintSize("A5 (14.8 × 21 سم)")).toMatchObject({ width: 14.8, height: 21, beside: "card" });
    expect(readPrintSize("٥٠ × ٧٠ سم")).toMatchObject({ width: 50, height: 70 });
  });
  test("no number means no drawing", () => {
    for (const text of ["وسط", "XL", "A4", "85 × 200", "0 × 20 سم", "", undefined]) expect(readPrintSize(text), String(text)).toBeNull();
  });
  test("both shapes share one scale and fit the box, for every size sold", () => {
    const labels = [...catalog().products, ...catalog().inquiries]
      .flatMap((product) => product.customerChoices ?? []).flatMap((group) => group.values.map((value) => value.label));
    const sizes = labels.flatMap((label) => readPrintSize(label) ?? []);
    expect(sizes.length).toBeGreaterThan(10);
    for (const size of [...sizes, readPrintSize("14.8 × 21 سم")!]) {
      const { scale, print, other } = drawPrintSize(size);
      expect(print.width / size.width).toBeCloseTo(scale);
      expect(print.height / size.height).toBeCloseTo(scale);
      expect(print.width + other.width + 28).toBeLessThanOrEqual(300.001);
      expect(Math.max(print.height, other.height)).toBeLessThanOrEqual(150.001);
    }
  });
});

describe("one shape for every picture", () => {
  test("how much of a cover is cut", () => {
    expect(cutShare(1200, 900)).toEqual({ share: 0, across: false });
    expect(cutShare(1200, 800)).toEqual({ share: 11, across: true });
    expect(cutShare(900, 1600)).toEqual({ share: 58, across: false });
    expect(cutShare(0, 0).share).toBe(0);
  });
  test("cards, gallery and thumbnails share 4:3", () => {
    const css = read("src/app/shop.css");
    expect(css).toMatch(/\.artwork \{[^}]*aspect-ratio: 4 \/ 3/);
    for (const place of [".product-picture", ".gallery-main", ".gallery button"])
      expect(css, place).not.toMatch(new RegExp(`${place.replace(".", "\\.")} \\.artwork \\{[^}]*aspect-ratio`));
  });
  test("the marked part of a cover reaches the shop, and older products need none", () => {
    const { config } = cleanProductionState();
    expect(config.products.every((product) => product.imageFocus === undefined)).toBe(true);
    const product = config.products.find((item) => item.active || item.inquiries)!;
    product.imageFocus = { x: 50, y: 10 };
    const shown = publicCatalog(config);
    const found = [...shown.products, ...shown.inquiries].find((item) => item.id === product.id)!;
    expect(found.imageFocus).toEqual({ x: 50, y: 10 });
    expect(cardItem(found, shown).imageFocus).toEqual({ x: 50, y: 10 });
    expect(productSchema.shape.imageFocus.safeParse({ x: 120, y: 0 }).success).toBe(false);
  });
});

test("the picture under a resting mouse is another right picture of the same product", () => {
  const shown = catalog();
  const cards = [...shown.products, ...shown.inquiries].map((product) => cardItem(product, shown));
  const seconds = cards.filter((card) => card.secondImage);
  expect(seconds.length).toBeGreaterThan(100);
  const wrong = new Set(wrongThirdPictures.map((id) => `${id}-printing-egypt-size`));
  for (const card of seconds) {
    expect(card.secondImage, card.id).not.toBe(card.image);
    expect(bundledProductImages.has(card.secondImage!), card.id).toBe(true);
    expect(wrong.has(card.secondImage!), card.id).toBe(false);
  }
});

test("the home stage turns launch products only, each with its own card price", () => {
  const shown = catalog(), all = [...shown.products, ...shown.inquiries];
  const { stage } = homeSlice(shown);
  expect(stage.length).toBeGreaterThan(3);
  for (const piece of stage) {
    const product = all.find((item) => item.slug === piece.slug)!;
    expect(LAUNCH_PRODUCT_IDS.has(product.id), piece.slug).toBe(true);
    expect(clipSubjects.find(({ clip }) => clip === piece.clip)?.shows, piece.slug).toContain(product.id);
    expect(piece.price?.amount).toBe(startingPriceInfo(product)?.price);
  }
  expect(heroStage.some(({ slug }) => /mug/.test(slug))).toBe(false);
});
