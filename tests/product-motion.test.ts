import { expect, test } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import {
  bundledVideos,
  clipSubjects,
  MAX_VIDEO_BYTES,
  resolveProductVideo,
  videoSeoName,
} from "../src/lib/product-video";
import { publicCatalog } from "../src/lib/pricing";
import { cleanProductionState } from "../src/lib/production-initialization";
import { productSchema } from "../src/lib/schema";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("bundled loops in the current palette are shown", () => {
  for (const id of ["business-cards", "flyers", "printing-stickers", "printed-mugs"]) {
    expect(bundledVideos[id]?.src).toMatch(/^\/shop\/motion\/.+\.mp4$/);
    expect(resolveProductVideo({ id, slug: id, name: id })?.src).toBe(bundledVideos[id]?.src);
  }
});

test("owner video wins, disable hides bundled, unknown product has none", () => {
  expect(resolveProductVideo({
    id: "business-cards", name: "كروت",
    video: { src: "/api/v1/media/x", poster: "", alt: "", enabled: true },
  })?.src).toBe("/api/v1/media/x");
  expect(resolveProductVideo({
    id: "business-cards", name: "كروت",
    video: { src: "", poster: "", alt: "", enabled: false },
  })).toBeUndefined();
  expect(resolveProductVideo({ id: "nope", name: "x" })).toBeUndefined();
});

test("schema accepts owner video and defaults enabled", () => {
  const parsed = productSchema.shape.video.parse({ src: "/api/v1/media/abc" });
  expect(parsed?.enabled).toBe(true);
  expect(MAX_VIDEO_BYTES).toBe(1024 * 1024);
  expect(videoSeoName("Business Cards!")).toBe("business-cards-printing-egypt-video");
});

test("motion stays off cards and respects performance contract in code", () => {
  const storefront = read("src/components/v2/storefront.tsx");
  const card = storefront.slice(storefront.indexOf("export function ProductCard"), storefront.indexOf("function CatalogSearch"));
  expect(card.length).toBeGreaterThan(500);
  expect(card).not.toContain("ProductVideo");
  const player = read("src/components/product-video.tsx");
  expect(player).toContain('preload="none"');
  // Less motion or less data asked for: nothing starts by itself (motion.tsx).
  expect(player).toContain("useCalm()");
  const motion = read("src/components/v2/motion.tsx");
  expect(motion).toContain("prefers-reduced-motion");
  expect(motion).toContain("saveData");
  expect(player).toContain("IntersectionObserver");
  // Interactive 3D viewer removed 2026-12-23 at the owner's direction.
  expect(storefront).not.toContain("Product3D");
});

test("a clip appears only on a product it actually shows", () => {
  const catalog = publicCatalog(cleanProductionState().config);
  const products = [...catalog.products, ...catalog.inquiries];
  const reviewed = new Map(clipSubjects.flatMap(({ clip, shows }) => shows.map((id) => [id, clip])));
  for (const product of products) {
    const clip = resolveProductVideo(product)?.src.match(/motion\/(.+)\.mp4$/)?.[1];
    expect(clip, product.id).toBe(reviewed.get(product.id));
  }
  // One product never sits under two clips, and every clip has its files.
  expect(reviewed.size).toBe(clipSubjects.flatMap(({ shows }) => shows).length);
  for (const { clip, shows } of clipSubjects) {
    expect(shows.length, clip).toBeLessThanOrEqual(3);
    for (const file of [`${clip}.mp4.b64`, `${clip}-poster.webp.b64`])
      expect(existsSync(new URL(`../assets/product-videos/${file}`, import.meta.url)), file).toBe(true);
  }
  // Clips that show several products at once belong to none of them.
  for (const mixed of ["promo-loop", "sign-board-loop", "label-tag-loop", "notebook-calendar-loop", "poster-canvas-loop",
    "folded-brochure-loop", "envelope-mailer-loop", "wrap-tape-loop", "bottle-cup-loop", "apparel-loop", "roll-up-loop"])
    expect(clipSubjects.some(({ clip }) => clip === mixed), mixed).toBe(false);
  // The pages that showed business cards before.
  for (const id of ["nfc-cards", "tickets-vouchers", "greeting-cards", "appointment", "sebaa-invitations"])
    expect(bundledVideos[id], id).toBeUndefined();
});

test("images serve originals directly (no Vercel transformation quota)", () => {
  const config = read("next.config.ts");
  expect(config).toContain("images: { unoptimized: true }");
});

test("conversion events carry no fake IDs and all go through one function", () => {
  const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((name) => /\.tsx?$/.test(name)).map((name) => name.replaceAll("\\", "/"));
  const speaks = files.filter((name) => /\b(?:fbq|gtag|ttq|snaptr|dataLayer)\b/.test(read(`src/${name}`)));
  // Only the platforms' own files know the platforms' words.
  expect(speaks.filter((name) => !name.startsWith("lib/tracking/platforms/"))).toEqual([]);
  // The dashboard shows an example of each number's shape; it is never loaded.
  for (const name of files.filter((item) => item !== "components/ads-tracking.tsx")) expect(read(`src/${name}`), name).not.toMatch(/["'`](?:G-[A-Z0-9]{8,}|GTM-[A-Z0-9]{6,}|AW-\d{8,})["'`]/);
  expect(read("src/components/v2/product.tsx")).toContain('track("add_to_cart"');
  expect(read("src/components/v2/cart-page.tsx")).toContain('track("begin_checkout"');
  expect(read("src/components/v2/cart-page.tsx")).toContain("<WhatsAppLeadLink");
  expect(read("src/components/whatsapp-lead-link.tsx")).toContain("recordWhatsAppClick(");
  expect(read("src/components/quote-request.tsx")).toContain('track("quote_request"');
});

test("the clip has its own place under the pictures, and thumbnails have no caption text", () => {
  // The owner asked for this twice (24 and 30 December 2026): never a gallery slide.
  const storefront = read("src/components/v2/storefront.tsx");
  const photos = storefront.slice(storefront.indexOf("export function ProductPhotos"), storefront.indexOf("/* ---------- Home"));
  const gallery = photos.slice(0, photos.indexOf("export function ProductMotion"));
  expect(gallery.length).toBeGreaterThan(1000);
  expect(gallery).not.toMatch(/<ProductVideo|<ProductMotion/);
  const page = read("src/app/(ar)/products/[slug]/page.tsx");
  expect(page.indexOf("<ProductMotion")).toBeGreaterThan(page.indexOf("<ProductConfigurator"));
  expect(read("src/app/shop.css")).toContain(".product-layout > .product-motion { grid-area: 2 / 1; }");
  expect(photos).toContain("<ProductVideo");
  expect(photos).not.toContain("<small>{image.label}</small>");
});
