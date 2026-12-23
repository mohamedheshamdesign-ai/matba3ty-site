import { describe, expect, it } from "vitest";
import { cleanProductionState, applyCardPaper20261223 } from "../src/lib/production-initialization";
import { resolveCustomerChoices } from "../src/lib/customer-choices";

describe("card paper 300/350 (owner-directed 2026-12-23)", () => {
  it("business cards show 300/350g instead of generic 80/100/130g", () => {
    const config = cleanProductionState().config;
    const product = config.products.find((p) => p.id === "business-cards");
    expect(product).toBeTruthy();
    const groups = resolveCustomerChoices(config, product!);
    const paper = groups.find((g) => g.id === "card-paper");
    expect(paper?.values.map((v) => v.label)).toEqual(["كوشيه 300 جرام", "350 جرام"]);
    expect(paper?.defaultValueId).toBe("card-paper-300");
    expect(groups.some((g) => g.id === "paper-type")).toBe(false);
    // 300g at approved base (no delta), 350g honestly unpriced.
    expect(paper?.values[0].priceDelta).toBe("0");
    expect(paper?.values[0].paperId).toBe("kwshyh-slym-300");
    expect(paper?.values[1].priceDelta).toBe("");
  });

  it("migration is one-time and preserves owner-edited paper assignments", () => {
    const config = cleanProductionState().config;
    const again = applyCardPaper20261223(config);
    expect(again).toBe(config);
    const legacy = structuredClone(config);
    legacy.cardPaper20261223Applied = false;
    const product = legacy.products.find((p) => p.id === "business-cards")!;
    product.customerChoices = product.customerChoices.map((a) =>
      a.groupId === "card-paper"
        ? { groupId: "paper-type", valueOverrides: [{ valueId: "paper-130", enabled: true, label: "ورقي الخاص" }] }
        : a);
    const migrated = applyCardPaper20261223(legacy);
    const after = migrated.products.find((p) => p.id === "business-cards")!;
    expect(after.customerChoices.some((a) => a.groupId === "paper-type")).toBe(true);
  });
});
