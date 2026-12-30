import { describe, expect, it } from "vitest";
import { sectors } from "@/lib/categories";
import { publicPaths } from "@/lib/discoverability";
import { starterLanding } from "@/lib/landing-pages";
import { listingPage, shellCatalog, starterList } from "@/lib/listing";
import { publicCatalog } from "@/lib/pricing";
import { cleanProductionState } from "@/lib/production-initialization";
import { configSchema } from "@/lib/schema";
import { defaultStarters, publicStarters } from "@/lib/starters";

const config = cleanProductionState().config;
const catalog = publicCatalog(config);
const all = [...catalog.products, ...catalog.inquiries];

describe("«إنت بتبدأ إيه؟»", () => {
  it("offers three lists of three to eight products the shop has", () => {
    expect(catalog.starters.map((item) => item.name)).toEqual(["حلويات من البيت", "كافيه أو مطعم جديد", "محل أو عيادة جديدة"]);
    for (const starter of defaultStarters) {
      const ids = [...starter.first, ...starter.later];
      expect(ids.length).toBeGreaterThanOrEqual(3);
      expect(ids.length).toBeLessThanOrEqual(8);
      expect(new Set(ids).size).toBe(ids.length);
      for (const id of ids) expect(all.some((item) => item.id === id), id).toBe(true);
    }
  });
  it("opens each list in the order the owner chose", () => {
    const sweets = starterList(catalog, "sweets")!;
    expect(sweets.first.map((item) => item.id)).toEqual(defaultStarters[0].first);
    expect(sweets.later.map((item) => item.id)).toEqual(defaultStarters[0].later);
    expect(starterList(catalog, "made-up")).toBeUndefined();
    expect(starterList(catalog, undefined)).toBeUndefined();
  });
  it("never shows a hidden product, a repeated one, a short list or a closed one", () => {
    const shown = new Set(["a", "b", "c", "d"]);
    const starter = (values: object) => ({ id: "x", name: "س", note: "", visible: true, first: ["a", "gone", "a"], later: ["b", "a", "c"], ...values });
    expect(publicStarters({ starters: [starter({})] }, shown)).toEqual([{ id: "x", name: "س", note: "", first: ["a"], later: ["b", "c"] }]);
    expect(publicStarters({ starters: [starter({ visible: false })] }, shown)).toEqual([]);
    expect(publicStarters({ starters: [starter({ later: [] })] }, shown)).toEqual([]);
    expect(publicStarters({ starters: [starter({ name: "" })] }, shown)).toEqual([]);
  });
  it("gives a shop saved before this the drafts, and keeps what the owner saves", () => {
    const { starters, ...before } = config;
    expect(starters).toEqual(defaultStarters);
    expect(configSchema.parse(before).starters).toEqual(defaultStarters);
    expect(configSchema.parse({ ...before, starters: [] }).starters).toEqual([]);
    expect(configSchema.safeParse({ ...before, starters: [defaultStarters[0], defaultStarters[0]] }).success).toBe(false);
  });
  it("is only sent to the products page", () => expect(shellCatalog(catalog).starters).toEqual([]));
  it("gives sweets from home advice of its own, and search engines its page", () => {
    expect(starterLanding("sweets")!.choose[0].text).toContain("علبة سادة");
    expect(starterLanding("cafe")!.heading).toContain("الكافيه");
    expect(starterLanding("shop")).toBeUndefined();
    const paths = publicPaths(config);
    expect(paths).toContain("/products?start=sweets");
    expect(paths).not.toContain("/products?start=cafe");
  });
});

it("opens the restaurants page with the menu, then what goes with the order, then flyers", () => {
  const ids = listingPage(catalog, { sector: "restaurants", limit: 48 }).items.map((item) => item.id);
  const place = ["printing-menus", "sealing-stickers", "takeaway-bags", "food-boxes", "thank-you", "flyers"].map((id) => ids.indexOf(id));
  expect(place[0]).toBe(0);
  expect([...place].sort((a, b) => a - b)).toEqual(place);
  const sector = sectors.find((item) => item.id === "restaurants")!;
  expect([...ids].sort()).toEqual(sector.productIds.filter((id) => all.some((item) => item.id === id)).sort());
  // Another order asked for wins over ours.
  expect(listingPage(catalog, { sector: "restaurants", sort: "name", limit: 1 }).items[0].id).not.toBe("printing-menus");
});
