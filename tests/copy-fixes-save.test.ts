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
import { applyCopyFixes, configVersion } from "../src/lib/admin";
import { requestQuote } from "../src/lib/quotations";
import { digest } from "../src/lib/security";
import { demoConfig } from "../src/lib/seed";

const person = (role: "owner" | "staff", permissions: string[] = []) =>
  ({ id: randomUUID(), role, active: true, permissions, name: "Fictional" }) as State["staff"][number];
const owner = person("owner");
const packer = person("staff", ["orders"]);

beforeEach(() => {
  const config = structuredClone(demoConfig);
  config.products[0].name = "روشيتات";
  config.products[0].seededPrice = true;
  saved.state = { config, staff: [owner, packer], orders: [], uploads: [], audit: [], priceHistory: [] };
});

const key = () => `product:${saved.state.config.products[0].id}:name`;
const save = (who: typeof owner, keys = [key()], version = configVersion(saved.state.config)) =>
  applyCopyFixes(who as Parameters<typeof applyCopyFixes>[0], keys, version);

it("saves an approved name and touches nothing else, prices included", async () => {
  const before = structuredClone(saved.state.config);
  const result = await save(owner);
  expect(result).toEqual({ applied: 1, version: configVersion(saved.state.config) });
  before.products[0].name = "روشتات";
  expect(saved.state.config).toEqual(before);
  expect(saved.state.audit.at(-1)?.action).toBe("config.copy-fixes.applied");
  expect(saved.state.priceHistory).toHaveLength(1);
});

it("writes nothing for an unknown key, an old version, or staff without the catalogue", async () => {
  const before = structuredClone(saved.state);
  expect(await save(owner, ["product:nothing:name"])).toMatchObject({ applied: 0 });
  await expect(save(owner, [key()], "0".repeat(64))).rejects.toMatchObject({ status: 409 });
  await expect(save(packer)).rejects.toMatchObject({ status: 403 });
  expect(saved.state).toEqual(before);
});

it("never saves a correction that no longer fits its field", async () => {
  const product = saved.state.config.products[0];
  product.customerChoices = [];
  product.paperIds = [];
  product.sizeIds = [];
  product.finishingIds = [];
  const text = "حدد الشكل.";
  product.shortDescription = "ا".repeat(250 - text.length) + text;
  const before = structuredClone(saved.state);
  await expect(save(owner, [`product:${product.id}:shortDescription`])).rejects.toMatchObject({ status: 400 });
  expect(saved.state).toEqual(before);
});

it("a quote reads the same name as the shop, before and after the correction", async () => {
  const ask = () => requestQuote(saved.state, {
    key: randomUUID(), name: "عميل تجريبي", phone: "01000000000", destination: "القاهرة",
    items: [{ product: saved.state.config.products[0].id, quantity: 300, notes: "", files: [] }],
  }, digest("fictional guest"));
  ask();
  await save(owner);
  ask();
  expect(saved.state.quotations!.map((quote) => quote.items[0].title)).toEqual(["روشتات", "روشتات"]);
});
