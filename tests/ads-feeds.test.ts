import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import { cleanProductionState } from "../src/lib/production-initialization";
import { feedCsv, feedXml, productFeed, type FeedItem } from "../src/lib/product-feeds";
import { ownPictures, wrongMainPictures } from "../src/lib/product-image";
import { publicCatalog } from "../src/lib/pricing";
import { isShown } from "../src/lib/product-visibility";
import { qrSquares } from "../src/lib/qr";

const config = () => cleanProductionState().config;

test("an ad only ever shows a product with its own picture and the very price on the shop", () => {
  const shop = config();
  // As if the owner had approved every price, so the pictures decide.
  shop.settings.pricesVerified = true;
  const { items, left } = productFeed(shop), shown = shop.products.filter(isShown);
  expect(items.length).toBeGreaterThan(5);
  expect(items.length + left.length).toBe(shown.length);
  const catalog = publicCatalog(shop) as unknown as { products: { id: string }[]; inquiries?: { id: string }[] };
  const onShop = new Set([...catalog.products, ...(catalog.inquiries ?? [])].map((item) => item.id));
  const pictures = new Map<string, number>();
  for (const product of shown) pictures.set(ownPictures(product)[0], (pictures.get(ownPictures(product)[0]) ?? 0) + 1);
  for (const item of items) {
    expect(onShop.has(item.id), item.id).toBe(true);
    expect(item.price, item.id).toMatch(/^\d+\.\d{2} EGP$/);
    expect(pictures.get(item.imageId), item.id).toBe(1);
    expect(wrongMainPictures, item.id).not.toContain(item.id);
    expect(item.image, item.id).toMatch(/\/feeds\/image\/[A-Za-z0-9_-]+\.jpg$/);
    expect(item.title, item.id).toMatch(/ – \S/);
  }
});
test("a product leaves the list when its price is not approved, it is hidden, or another product takes its picture", () => {
  const shop = config(), before = productFeed(shop), taken = before.items[0], product = shop.products.find((item) => item.id === taken.id)!;
  expect(before.left.filter((item) => item.reason === "waiting").length + before.left.filter((item) => item.reason === "price").length).toBeGreaterThan(0);
  const other = shop.products.find((item) => isShown(item) && item.id !== taken.id && !before.items.some((one) => one.id === item.id))!;
  other.image = taken.imageId;
  expect(productFeed(shop).left.find((item) => item.id === taken.id)?.reason).toBe("shared");
  const hidden = config(), gone = hidden.products.find((item) => item.id === product.id)!;
  gone.active = false;
  gone.inquiries = false;
  const after = productFeed(hidden);
  expect(after.items.some((item) => item.id === taken.id)).toBe(false);
  expect(after.left.find((item) => item.id === taken.id)?.reason).toBe("hidden");
});
const risky: FeedItem = { id: "=1+1", title: 'كروت "لامعة", سميكة', description: "<b>&\u0001 نص", link: "https://x/a?b=1&c=2", image: "https://x/i.jpg", imageId: "i", price: "350.00 EGP", category: "@cat" };
test("no text in a product can run in a spreadsheet or break the lists", () => {
  const [head, row] = feedCsv([risky], "meta").split("\r\n");
  expect(head.startsWith('"id","title"')).toBe(true);
  expect(feedCsv([], "tiktok").startsWith('"sku_id"')).toBe(true);
  expect(row).toContain(`"'=1+1"`);
  expect(row).toContain(`"'@cat"`);
  expect(row).toContain('"كروت ""لامعة"", سميكة"');
  const xml = feedXml([risky]);
  expect(xml).toContain("&lt;b&gt;&amp; نص");
  expect(xml).toContain("https://x/a?b=1&amp;c=2");
  expect(xml).not.toContain("\u0001");
});
test("the QR code is the one a separate reader opened", () => {
  // Read back with OpenCV on 29 December 2026; the fingerprints keep them so.
  const mark = (text: string) => { const squares = qrSquares(text)!; return [squares.length, createHash("sha256").update(squares.map((row) => row.map(Number).join("")).join("\n")).digest("hex").slice(0, 16)]; };
  expect(mark("https://www.matba3ty.store/")).toEqual([29, "59d59dd8fb9baa31"]);
  expect(mark("https://www.matba3ty.store/products/business-cards?utm_source=facebook&utm_medium=paid&utm_campaign=ramadan-cards")).toEqual([45, "17da950decca3785"]);
  expect(mark("مطبعتي كروت")).toEqual([25, "77add140e0f14067"]);
  expect(qrSquares("x".repeat(214))).toBeNull();
});
