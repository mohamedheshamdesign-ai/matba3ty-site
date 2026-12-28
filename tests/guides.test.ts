import { describe, expect, it } from "vitest";
import { publicPaths } from "@/lib/discoverability";
import { demoConfig } from "@/lib/seed";
import { findGuide, guidePath, guides } from "@/lib/guides";

describe("print guides", () => {
  it("are complete, linked to each other and listed in the sitemap", () => {
    const paths = publicPaths(demoConfig);
    expect(new Set(guides.map((guide) => guide.slug)).size).toBe(guides.length);
    for (const guide of guides) {
      expect(paths).toContain(guidePath(guide.slug));
      expect(guide.title.length, guide.slug).toBeLessThanOrEqual(60);
      expect(guide.description.length, guide.slug).toBeLessThanOrEqual(155);
      for (const slug of guide.related) expect(findGuide(slug), slug).toBeDefined();
      for (const row of guide.table?.rows ?? []) expect(row).toHaveLength(guide.table!.head.length);
    }
  });
  it("never state a price or a delivery time", () => {
    expect(JSON.stringify(guides)).not.toMatch(/جنيه|ج\.م|\d+\s*(ساعة|يوم|أيام)/);
  });
});
