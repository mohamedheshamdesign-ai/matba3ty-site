import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CartItem } from "@/components/v2/cart";
import { forgetRecent, readRecent, RECENT_LIMIT, rememberOrder, sameOrderKey, withRecent } from "@/components/v2/recent";

const item = (quantity = 100, extra: Partial<CartItem> = {}): CartItem => ({
  key: "line", productId: "business-cards", sizeId: "pack", paperId: "pack", sides: 1,
  finishingIds: [], quantity, name: "كروت شخصية", options: "وش واحد", fileName: "", price: "200",
  priceState: "confirmed", packs: 1, selectedChoices: [{ groupId: "sides", valueId: "one-side" }], ...extra,
});

describe("orders to repeat on this device", () => {
  let store: Record<string, string>;
  beforeEach(() => {
    store = {};
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store[key] ?? null,
      setItem: (key: string, value: string) => { store[key] = value; },
      removeItem: (key: string) => { delete store[key]; },
    });
    vi.stubGlobal("window", { dispatchEvent: () => true });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("keeps the newest first, once each, and never more than the limit", () => {
    for (let index = 1; index <= RECENT_LIMIT + 2; index++) rememberOrder([item(index * 100)]);
    expect(readRecent().map((order) => order.items[0].quantity)).toEqual([700, 600, 500, 400, 300]);
    rememberOrder([item(400, { price: "999" })]);
    expect(readRecent().map((order) => order.items[0].quantity)).toEqual([400, 700, 600, 500, 300]);
  });

  it("keeps choices only, without uploaded files", () => {
    const [order] = withRecent([], [item(100, {
      uploadId: "11111111-1111-4111-8111-111111111111", artworkNote: "ملاحظة", fileName: "design.pdf", confirmedIn: "MT-1",
    })], "a", "2026-12-29T10:00:00.000Z");
    expect(order.items[0]).toEqual(item(100));
  });

  it("compares choices whatever their order, and tells different ones apart", () => {
    const first = item(100, { selectedChoices: [{ groupId: "a", valueId: "1" }, { groupId: "b", valueId: "2" }] });
    const second = item(100, { key: "other", price: "1", selectedChoices: [{ groupId: "b", valueId: "2" }, { groupId: "a", valueId: "1" }] });
    expect(sameOrderKey([first])).toBe(sameOrderKey([second]));
    expect(sameOrderKey([first])).not.toBe(sameOrderKey([item(200)]));
  });

  it("ignores damaged or foreign saved data and can be cleared", () => {
    for (const bad of ["{", "null", "{}", '[null,{"id":"x"}]', JSON.stringify([{ id: "x", at: "no", items: [item()] }]),
      JSON.stringify([{ id: "x", at: "2026-12-29", items: [{ name: "x" }] }])]) {
      store.mt_recent = bad;
      expect(readRecent(), bad).toEqual([]);
    }
    rememberOrder([item()]);
    expect(readRecent()).toHaveLength(1);
    forgetRecent();
    expect(readRecent()).toEqual([]);
  });

  it("never breaks the WhatsApp press when storage is blocked", () => {
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => { throw new Error("blocked"); } });
    expect(() => rememberOrder([item()])).not.toThrow();
  });
});
