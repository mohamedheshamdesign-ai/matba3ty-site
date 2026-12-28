import { describe, expect, it } from "vitest";
import { explainConfigError } from "../src/lib/config-errors";
import { plainNumber } from "../src/lib/number-input";
import { priceApprovalSummary } from "../src/lib/price-approval";
import { cleanProductionState, normalizeStoredConfig } from "../src/lib/production-initialization";
import { publicCatalog } from "../src/lib/pricing";
import { configSchema } from "../src/lib/schema";
import { demoConfig } from "../src/lib/seed";

const config = configSchema.parse(cleanProductionState().config);
const explain = (change: (draft: typeof config) => void) => {
  const draft = structuredClone(config);
  change(draft);
  const result = configSchema.safeParse(draft);
  if (result.success) throw new Error("Expected a refusal");
  return explainConfigError(result.error, draft);
};

describe("numbers typed in the dashboard", () => {
  it("accepts Arabic digits, marks and separators", () => {
    for (const [typed, saved] of [
      ["١٢٫٥", "12.5"], ["12,5", "12.5"], ["1,250", "1250"], ["١٬٢٥٠٫٧٥", "1250.75"], [" 90 ", "90"], ["12.", "12."],
    ]) expect(plainNumber(typed)).toBe(saved);
  });
});

describe("save refusals name the record and the field", () => {
  it("for a price that is not a number", () => {
    const message = explain((draft) => { draft.papers[2].pricePerUnit = "abc"; });
    expect(message).toContain(config.papers[2].name);
    expect(message).toContain("سعر وحدة الورق");
  });
  it("for an empty name and a repeated link", () => {
    expect(explain((draft) => { draft.papers[0].name = ""; })).toContain("الاسم");
    expect(explain((draft) => { draft.products[1].slug = draft.products[0].slug; })).toContain("نفس الرابط");
  });
  it("never shows an internal English message", () => {
    expect(explain((draft) => { draft.categories = []; })).not.toMatch(/Missing|Broken|Invalid/);
  });
});

it("counts every visible product in the price summary, not only direct-sale ones", () => {
  expect(priceApprovalSummary(config).states.activeProducts).toBe(147);
});

describe("reading the stored shop twice", () => {
  // The dashboard version is a hash of this result, so a second pass that
  // still changes something refuses the owner's next save.
  it.each([
    ["an empty shop", {}],
    ["the demo shop", demoConfig],
    ["a shop saved before the catalogue updates", {
      ...demoConfig, workbook20261224Applied: false, pricedExcel20261222Applied: false,
      vistaprintCatalogInitialized: false, launchPricesSeeded: false,
    }],
  ])("gives the same result for %s", (_, stored) => {
    const once = normalizeStoredConfig(structuredClone(stored));
    expect(normalizeStoredConfig(structuredClone(once))).toEqual(once);
  });
});

describe("archiving a quote product", () => {
  const listed = (change: object) => {
    const draft = structuredClone(config);
    Object.assign(draft.products[0], { saleMode: "quote", active: false, inquiries: false }, change);
    const catalog = publicCatalog(draft);
    return [...catalog.products, ...catalog.inquiries].some((item) => item.id === draft.products[0].id);
  };
  it("takes it off the shop", () => expect(listed({ hidden: true })).toBe(false));
  it("keeps older quote products that never had the flag", () => expect(listed({})).toBe(true));
  it("shows it again once it is published", () => expect(listed({ hidden: false, inquiries: true })).toBe(true));
});
