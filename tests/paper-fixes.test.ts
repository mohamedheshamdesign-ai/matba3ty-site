import { randomUUID } from "node:crypto";
import { beforeEach, expect, it, vi } from "vitest";
import type { State } from "../src/lib/storage";

const saved = vi.hoisted(() => ({ state: {} as State }));
vi.mock("../src/lib/storage", async (load) => ({
  ...await load<typeof import("../src/lib/storage")>(),
  mutate: async (operation: (state: State) => unknown) => {
    const next = structuredClone(saved.state);
    const result = operation(next);
    saved.state = next;
    return result;
  },
}));
import { applyPaperFixes, configVersion } from "../src/lib/admin";
import { resolveCustomerChoices } from "../src/lib/customer-choices";
import { paperWeight, stiffPaperProducts, suggestedPaperFixes, withPaperFixes } from "../src/lib/paper-fixes";
import { cleanProductionState } from "../src/lib/production-initialization";
import { configSchema, type ShopConfig } from "../src/lib/schema";

const fresh = () => structuredClone(cleanProductionState().config);
const product = (config: ShopConfig, id: string) => config.products.find((item) => item.id === id)!;
const papers = (config: ShopConfig, id: string) =>
  resolveCustomerChoices(config, product(config, id)).find((group) => /paper/.test(group.id))!;
const approveAll = (config: ShopConfig) =>
  withPaperFixes(config, suggestedPaperFixes(config).map((fix) => ({ key: fix.key, paper: fix.suggested }))).config;

it("no card, folder, cover or menu suggests or offers paper under 200 g once approved", () => {
  const config = approveAll(fresh());
  expect(stiffPaperProducts).toHaveLength(22);
  for (const id of stiffPaperProducts) {
    const group = papers(config, id);
    const suggested = group.values.find((value) => value.id === group.defaultValueId)!;
    expect(paperWeight(suggested.label), id).toBeGreaterThanOrEqual(200);
    expect(suggested.priceDelta, id).toBe("0");
    for (const value of group.values) expect(paperWeight(value.label), `${id} ${value.label}`).toBeGreaterThanOrEqual(200);
  }
  expect(configSchema.safeParse(config).success).toBe(true);
  expect(suggestedPaperFixes(config)).toEqual([]);
});

it("no «كوشيه» is left without a weight", () => {
  const config = approveAll(fresh());
  for (const item of config.products)
    for (const group of resolveCustomerChoices(config, item))
      for (const value of group.values)
        if (value.label.includes("كوشيه")) expect(paperWeight(value.label), `${item.id} ${value.label}`).not.toBeNull();
});

it("moves no price, and changes only the approved product", () => {
  const before = fresh();
  const next = withPaperFixes(before, [{ key: "stiff:thank-you", paper: "card-paper-350" }]).config;
  expect(papers(next, "thank-you").defaultValueId).toBe("card-paper-350");
  expect(papers(next, "thank-you").values.map((value) => value.priceDelta)).toEqual(["", "0"]);
  const rest = (config: ShopConfig) => config.products.map((item) =>
    item.id === "thank-you" ? { ...item, customerChoices: item.customerChoices.slice(1) } : item);
  expect(rest(next)).toEqual(rest(before));
});

it("names the weight of «كوشيه» and keeps its addition, or takes it away", () => {
  const before = fresh();
  const next = withPaperFixes(before, [{ key: "coated:flyers", paper: "150" }, { key: "coated:printing-letterheads", paper: "remove" }]).config;
  expect(papers(next, "flyers").values.at(-1)).toMatchObject({ label: "كوشيه 150 جرام", priceDelta: papers(before, "flyers").values.at(-1)!.priceDelta });
  expect(papers(next, "printing-letterheads").values.map((value) => value.id)).toEqual(["paper-80", "paper-100", "paper-130"]);
});

it("leaves the owner's own wording alone and refuses a paper outside the list", () => {
  const config = fresh();
  product(config, "thank-you").customerChoices[0].valueOverrides.push({ valueId: "paper-100", enabled: true, label: "بريستول 220 جرام" });
  expect(suggestedPaperFixes(config).map((fix) => fix.key)).not.toContain("stiff:thank-you");
  expect(withPaperFixes(config, [{ key: "stiff:appointment", paper: "card-paper-80" }]).applied).toEqual([]);
});

const person = (role: "owner" | "staff", permissions: string[] = []) =>
  ({ id: randomUUID(), role, active: true, permissions, name: "Fictional" }) as State["staff"][number];
const owner = person("owner");
const packer = person("staff", ["orders"]);
beforeEach(() => {
  saved.state = { config: fresh(), staff: [owner, packer], orders: [], uploads: [], audit: [], priceHistory: [] };
});
const save = (who: typeof owner, version = configVersion(saved.state.config)) =>
  applyPaperFixes(who as Parameters<typeof applyPaperFixes>[0], [{ key: "stiff:printing-menus", paper: "heavy-paper-300" }], version);

it("saves for catalogue staff only, against the version they looked at", async () => {
  await expect(save(packer)).rejects.toMatchObject({ status: 403 });
  await expect(save(owner, "0".repeat(64))).rejects.toMatchObject({ status: 409 });
  expect(await save(owner)).toMatchObject({ applied: 1 });
  expect(papers(saved.state.config, "printing-menus").defaultValueId).toBe("heavy-paper-300");
  expect(saved.state.audit.at(-1)?.action).toBe("config.paper-fixes.applied");
});

it("offers the size the price is for as the opening one, and changes nothing before approval", () => {
  const config = fresh(), rollUp = product(config, "printing-roll-up");
  Object.assign(rollUp, { startingPrice: "1200", startingPriceUnit: "للوحدة 80×200 سم" });
  const fix = suggestedPaperFixes(config).find((item) => item.key === "size:printing-roll-up")!;
  expect(fix).toMatchObject({ from: "85 × 200 سم", suggested: "rollup-80x200", price: "1200" });
  const { config: next, applied } = withPaperFixes(config, [{ key: fix.key, paper: fix.suggested }]);
  expect(applied).toHaveLength(1);
  const size = resolveCustomerChoices(next, product(next, "printing-roll-up")).find((group) => group.id === "roll-up-size")!;
  expect(size.defaultValueId).toBe("rollup-80x200");
  expect(size.values).toHaveLength(5);
  expect(product(next, "printing-roll-up")).toMatchObject({ startingPrice: "1200", startingPriceUnit: "للوحدة 80×200 سم" });
  expect(suggestedPaperFixes(next).some((item) => item.key === fix.key)).toBe(false);
  expect(withPaperFixes(config, [{ key: fix.key, paper: "rollup-120x200" }]).applied).toHaveLength(0);
  product(config, "printing-roll-up").startingPriceUnit = "للوحدة";
  expect(suggestedPaperFixes(config).some((item) => item.kind === "size")).toBe(false);
});
