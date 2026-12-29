import { expect, it, vi } from "vitest";

const count = vi.hoisted(() => ({ hits: 0, broken: false }));
vi.mock("../src/lib/security", async (original) => {
  const real = await original<typeof import("../src/lib/security")>();
  return {
    ...real,
    rateLimit: async () => { count.hits += 1; },
    rateLimitSpent: async (_: string, limit: number) => {
      if (count.broken) throw new real.HttpError(503, "x");
      return count.hits >= limit;
    },
  };
});
const { countRefusedCoupon, couponBlocked } = await import("../src/lib/coupon-guard");

it("stops guessing after many refused codes, and never counts a look", async () => {
  for (let look = 0; look < 200; look++) expect(await couponBlocked()).toBeUndefined();
  for (let wrong = 0; wrong < 30; wrong++) await countRefusedCoupon();
  expect(await couponBlocked()).toContain("أكواد كتير");
});
it("looks at no code when the counter cannot be read", async () => {
  count.hits = 0;
  count.broken = true;
  expect(await couponBlocked()).toContain("ما قدرناش");
});
