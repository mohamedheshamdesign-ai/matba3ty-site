import { expect, test } from "vitest";
import { readFileSync } from "node:fs";
import {
  bundledVideos,
  MAX_VIDEO_BYTES,
  resolveProductVideo,
  resolveRotation,
  videoSeoName,
} from "../src/lib/product-video";
import { productSchema } from "../src/lib/schema";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("bundled loops resolve for pilot + category representatives", () => {
  for (const id of ["business-cards", "flyers", "printing-stickers", "printing-roll-up", "printing-paper-bags", "printed-mugs", "printing-boxes"]) {
    const video = resolveProductVideo({ id, slug: id, name: id });
    expect(video?.src).toMatch(/^\/shop\/motion\/.+\.mp4$/);
    expect(video?.poster).toMatch(/-poster\.webp$/);
    expect(video?.alt).toContain("توضيحي");
  }
  // Reworked archetype loop replaces the old rotation render.
  expect(resolveRotation({ id: "printed-mugs" })).toBeUndefined();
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
  const card = storefront.slice(storefront.indexOf("export function ProductCard"), storefront.indexOf("export function ProductPhotos"));
  expect(card).not.toContain("ProductVideo");
  expect(card).not.toContain("ProductMotion");
  const player = read("src/components/product-video.tsx");
  expect(player).toContain('preload="none"');
  expect(player).toContain("prefers-reduced-motion");
  expect(player).toContain("IntersectionObserver");
  // Interactive 3D viewer removed 2026-12-23 at the owner's direction.
  expect(storefront).not.toContain("Product3D");
  expect(Object.keys(bundledVideos).length).toBeGreaterThanOrEqual(147);
});

test("images serve originals directly (no Vercel transformation quota)", () => {
  const config = read("next.config.ts");
  expect(config).toContain("images: { unoptimized: true }");
});

test("conversion events are env-gated, no fake IDs", () => {
  const events = read("src/lib/analytics-events.ts");
  expect(events).toContain("NEXT_PUBLIC_GA4_ID");
  expect(events).not.toMatch(/G-[A-Z0-9]{6,}|GTM-[A-Z0-9]{6,}/);
  expect(read("src/components/v2/product.tsx")).toContain('trackConversion("add_to_cart"');
  expect(read("src/components/v2/cart-page.tsx")).toContain('trackConversion("cart_send"');
  expect(read("src/lib/client.ts")).toContain('trackConversion("quote_submit")');
});

test("video stays below gallery, thumbnails have no caption text (owner 2026-12-24)", () => {
  const storefront = read("src/components/v2/storefront.tsx");
  const photos = storefront.slice(storefront.indexOf("export function ProductPhotos"), storefront.indexOf("/* ---------- Home:"));
  expect(photos).toContain("<ProductMotion product={product} />");
  expect(photos).not.toContain("gallery-video-thumb");
  expect(photos).not.toContain("inGallery");
  expect(photos).not.toContain("<small>{image.label}</small>");
  expect(resolveProductVideo({ id: "business-cards", name: "كروت" })?.src).toBe("/shop/motion/business-cards-loop.mp4");
  expect(resolveProductVideo({ id: "printing-business-cards", name: "كروت" })?.src).toBe("/shop/motion/business-cards-loop.mp4");
});
