import { describe, expect, it, vi } from "vitest";
import { defaultChoiceGroups, resolveCustomerChoices } from "../src/lib/customer-choices";
import {
  applyDefaultCatalogSeeding,
  cleanProductionState,
  competitorProductSeeds,
  normalizeStoredConfig,
} from "../src/lib/production-initialization";
import { configSchema, type ShopConfig, type Staff } from "../src/lib/schema";
import { publicCatalog } from "../src/lib/pricing";
import { sitemapEntries, productInfo } from "../src/lib/discoverability";
import {
  choiceGroupErrors,
} from "../src/components/customer-choices-editor";
import type { State } from "../src/lib/storage";

const fixture = vi.hoisted(() => ({
  state: undefined as unknown,
}));

vi.mock("../src/lib/storage", async (importOriginal) => {
  const original = await importOriginal<typeof import("../src/lib/storage")>();
  return {
    ...original,
    readState: async () => structuredClone(fixture.state),
    mutate: async (operation: (state: State) => unknown) => {
      const state = structuredClone(fixture.state) as State;
      const value = operation(state);
      fixture.state = state;
      return value;
    },
  };
});

const competitorIds = [
  "printing-roll-up",
  "printing-paper-bags",
  "printing-boxes",
  "printing-menus",
  "printing-calendars",
  "printing-notebooks",
  "printing-invitations",
  "printing-brochures",
  "printing-posters",
];

function legacyConfig(): Record<string, unknown> {
  // The pre-seeding stored shape: 25 original products, blank-mapping seeded
  // library, no markers, no assignments.
  const clean = cleanProductionState().config;
  const legacy = structuredClone(clean) as unknown as Record<string, unknown>;
  delete legacy.defaultCatalogInitialized;
  legacy.choiceGroups = defaultChoiceGroups();
  legacy.products = (legacy.products as Record<string, unknown>[])
    .filter((product) => !competitorIds.includes(product.id as string))
    .map((product) => {
      const copy: Record<string, unknown> = { ...product, customerChoices: [] };
      delete copy.customerChoicesInitialized;
      return copy;
    });
  return legacy;
}

describe("clean default catalog", () => {
  it("adds the nine competitor products with seeded launch prices and default modes", () => {
    const config = cleanProductionState().config;
    expect(config.products).toHaveLength(147);
    expect(config.defaultCatalogInitialized).toBe(true);
    expect(competitorProductSeeds.map((seed) => seed.id)).toEqual(competitorIds);
    for (const id of competitorIds) {
      const product = config.products.find((item) => item.id === id)!;
      expect(product).toMatchObject({
        slug: id,
        otherCategories: [],
        active: false,
        inquiries: true,
        saleMode: ["printing-roll-up", "printing-paper-bags", "printing-boxes"].includes(id) ? "quote" : "detailed",
        listed: false,
        packs: [],
        customerChoicesInitialized: true,
      });
      expect(product.name.trim()).not.toBe("");
      expect(product.englishName?.trim()).not.toBe("");
      expect(product.englishDescription?.trim()).not.toBe("");
      expect(product.imageAlt?.trim()).not.toBe("");
      if (product.saleMode === "quote")
        expect(product.description).toContain("يُأكد على واتساب");
      else expect(product.description).not.toContain("طلب عرض سعر");
      expect(product.customerChoices.length).toBeGreaterThan(0);
    }
    // Launch prices are seeded and marked for owner review.
    expect(config.products.every((product) => product.packs.length === 0)).toBe(true);
    expect(config.products.every((product) => product.seededPrice)).toBe(true);
    const catalog = publicCatalog(config);
    for (const id of competitorIds) {
      const listing = catalog.inquiries.find((item) => item.id === id)!;
      expect(listing.saleMode).toBe(config.products.find((item) => item.id === id)!.saleMode);
      expect(listing.customerChoices.length).toBeGreaterThan(0);
    }
  });

  it("assigns sensible choices by product type and fills known covers", () => {
    const config = cleanProductionState().config;
    const groupsOf = (id: string) =>
      config.products
        .find((product) => product.id === id)!
        .customerChoices.map((assignment) => assignment.groupId);
    expect(groupsOf("business-cards")).toEqual([
      "card-paper", "protection", "sides", "quantity",
    ]);
    expect(groupsOf("thank-you")).toEqual(["paper-type", "protection", "sides", "quantity"]);
    expect(groupsOf("appointment")).toEqual(["paper-type", "protection", "sides", "quantity"]);
    expect(groupsOf("printing-presentation-folders")).toEqual(["paper-type", "protection", "sides", "quantity"]);
    expect(groupsOf("printing-stickers")).toEqual(["sticker-material", "protection", "quantity"]);
    expect(groupsOf("printing-letterheads")).toEqual(["paper-type", "sides", "quantity"]);
    expect(groupsOf("printing-prescriptions")).toEqual(["paper-type", "sides", "quantity"]);
    expect(groupsOf("certificates-printing")).toEqual(["paper-type", "sides", "quantity"]);
    expect(groupsOf("notebook-covers-printing")).toEqual(["paper-type", "sides", "quantity"]);
    expect(groupsOf("educational-notes-printing")).toEqual(["paper-type", "sides", "quantity"]);
    expect(groupsOf("rubber-stamps")).toEqual(["quantity-small"]);
    expect(groupsOf("printing-canvas")).toEqual(["size-banner", "quantity-small"]);
    // See-through film is one material: banner materials never belonged to it.
    expect(groupsOf("printing-seethrough")).toEqual(["size-banner", "quantity-small"]);
    expect(groupsOf("printing-banners")).toEqual(["banner-material", "size-banner", "quantity-small"]);
    expect(groupsOf("printing-flex")).toEqual(["banner-material", "size-banner", "quantity-small"]);
    expect(groupsOf("printing-vinyl")).toEqual(["sticker-material", "size-banner", "quantity-small"]);
    for (const id of ["logo-design", "visual-identity", "facebook-design", "instagram-design", "bag-design", "custom-boxes-design", "print-design"])
      expect(groupsOf(id)).toEqual([]);
    expect(groupsOf("printing-roll-up")).toEqual(["roll-up-size", "quantity-small"]);
    expect(groupsOf("printing-brochures")).toEqual(["paper-type", "protection", "sides", "quantity"]);

    const thankYou = config.products.find((product) => product.id === "thank-you")!;
    expect(thankYou.image).toBe("thank-you-cards-printing-egypt-main");
    expect(thankYou.imageAlt).toContain("كروت شكر");
    const appointment = config.products.find((product) => product.id === "appointment")!;
    expect(appointment.image).toBe("appointment-cards-printing-egypt-main");
    expect(appointment.imageAlt).toContain("كروت مواعيد");
    // Per-product overrides are only seeded additions (launch
    // paper/protection deltas, the owner priced workbook's deltas),
    // disabling values where they do not apply, and blanking an example
    // that belongs to another product (bag sizes on boxes).
    expect(
      config.products.every((product) =>
        product.customerChoices.every(
          (assignment) =>
            assignment.valueOverrides.every(
              (override) =>
                override.enabled === false || override.hint === "" ||
                (override.enabled && override.priceDelta !== undefined),
            ),
        ),
      ),
    ).toBe(true);
  });

  it("maps only exact master matches and leaves deltas unpriced", () => {
    const config = cleanProductionState().config;
    const paper = config.choiceGroups.find((group) => group.id === "paper-type")!;
    const byId = new Map(paper.values.map((value) => [value.id, value]));
    expect(byId.get("paper-80")?.paperId).toBe("tba-slym-80");
    expect(byId.get("paper-100")?.paperId).toBe("tba-slym-100");
    // Internal defaults so automatic pricing understands the choice; the
    // owner can remap in the advanced internal area. Deltas stay unpriced.
    expect(byId.get("paper-130")?.paperId).toBe("kwshyh-slym-130");
    expect(byId.get("paper-coated")?.paperId).toBe("kwshyh-slym-150");
    expect(paper.values.every((value) => value.priceDelta === "")).toBe(true);

    const protection = config.choiceGroups.find((group) => group.id === "protection")!;
    const protectionById = new Map(protection.values.map((value) => [value.id, value]));
    expect(protectionById.get("no-lamination")).toMatchObject({
      priceDelta: "0", finishingIds: [],
    });
    expect(protectionById.get("matte-lamination")).toMatchObject({
      priceDelta: "", finishingIds: ["f5"],
    });
    expect(protectionById.get("gloss-lamination")).toMatchObject({
      priceDelta: "", finishingIds: ["f4"],
    });
    // The mapped finishing rows are the exact-name master rows.
    expect(config.finishing.find((item) => item.id === "f5")?.name).toBe("سلوفان مطفي");
    expect(config.finishing.find((item) => item.id === "f4")?.name).toBe("سلوفان لامع");
  });
});

describe("legacy normalization seeding", () => {
  it("seeds competitor products and assignments once, preserving owner data", () => {
    const legacy = legacyConfig();
    const products = legacy.products as Record<string, unknown>[];
    const cards = products.find((product) => product.id === "business-cards")!;
    cards.name = "كروت محمد الخاصة";
    cards.image = "owner-cover";
    cards.imageAlt = "غلاف اختاره المالك";
    // An existing (partial) assignment list is the owner's: never expanded.
    cards.customerChoices = [{ groupId: "quantity", valueOverrides: [] }];
    const flyers = products.find((product) => product.id === "flyers")!;
    flyers.packs = [{ id: "pack-1", name: "باقة المالك", price: "500", cost: "300" }];
    flyers.listed = true;

    const config = normalizeStoredConfig(legacy);
    expect(configSchema.safeParse(config).success).toBe(true);
    expect(config.products).toHaveLength(147);
    expect(config.defaultCatalogInitialized).toBe(true);
    for (const id of competitorIds)
      expect(config.products.some((product) => product.id === id)).toBe(true);

    const seededCards = config.products.find((product) => product.id === "business-cards")!;
    expect(seededCards.name).toBe("كروت محمد الخاصة");
    expect(seededCards.image).toBe("owner-cover");
    expect(seededCards.imageAlt).toBe("غلاف اختاره المالك");
    expect(seededCards.customerChoices).toEqual([
      { groupId: "quantity", valueOverrides: [] },
    ]);
    const seededFlyers = config.products.find((product) => product.id === "flyers")!;
    expect(seededFlyers.packs).toEqual([
      { id: "pack-1", name: "باقة المالك", price: "500", cost: "300" },
    ]);
    expect(seededFlyers.customerChoices.map((a) => a.groupId)).toEqual([
      "paper-type", "protection", "sides", "quantity",
    ]);
    // Exact-match mappings were filled into the previously blank library.
    const protection = config.choiceGroups.find((group) => group.id === "protection")!;
    expect(
      protection.values.find((value) => value.id === "matte-lamination")?.finishingIds,
    ).toEqual(["f5"]);
    expect(config.products.every((product) => product.customerChoicesInitialized)).toBe(true);

    // A second normalize is a no-op.
    expect(normalizeStoredConfig(structuredClone(config))).toEqual(config);
  });

  it("respects deletions, toggles and empty assignments after initialization", () => {
    const config = cleanProductionState().config;
    // Owner deleted a competitor product, cleared one product's choices,
    // switched another to detailed, and deleted the paper group (with the
    // dashboard cascade removing its assignments).
    config.products = config.products.filter(
      (product) => product.id !== "printing-roll-up",
    );
    const cards = config.products.find((product) => product.id === "business-cards")!;
    cards.customerChoices = [];
    const menus = config.products.find((product) => product.id === "printing-menus")!;
    menus.saleMode = "detailed";
    config.choiceGroups = config.choiceGroups.filter(
      (group) => group.id !== "paper-type",
    );
    for (const product of config.products)
      product.customerChoices = product.customerChoices.filter(
        (assignment) => assignment.groupId !== "paper-type",
      );

    const normalized = normalizeStoredConfig(structuredClone(config));
    expect(normalized.products.some((product) => product.id === "printing-roll-up")).toBe(false);
    expect(
      normalized.products.find((product) => product.id === "business-cards")?.customerChoices,
    ).toEqual([]);
    expect(
      normalized.products.find((product) => product.id === "printing-menus")?.saleMode,
    ).toBe("detailed");
    expect(normalized.choiceGroups.some((group) => group.id === "paper-type")).toBe(false);
    expect(normalized.products).toHaveLength(146);
  });

  it("never throws on damaged or partial shapes and still seeds safely", () => {
    for (const shape of [
      undefined, null, 42, "x", [], {},
      { defaultCatalogInitialized: "yes", choiceGroups: [null, 7] },
      { products: [{ id: "broken", customerChoicesInitialized: "yes" }] },
      {
        categories: [{ id: "x", name: "تصنيف", description: "" }],
        products: "broken",
        choiceGroups: [{ id: "paper-type", values: "nope" }],
        defaultCatalogInitialized: false,
      },
    ]) {
      const config = normalizeStoredConfig(shape);
      expect(configSchema.safeParse(config).success).toBe(true);
      expect(config.products.length).toBeGreaterThan(0);
      expect(config.defaultCatalogInitialized).toBe(true);
    }
    // An emptied, initialized library stays empty and assignments stay off,
    // while competitor products are still seeded exactly once.
    const emptied = legacyConfig();
    emptied.choiceGroups = [];
    emptied.choiceLibraryInitialized = true;
    const config = normalizeStoredConfig(emptied);
    expect(config.choiceGroups).toEqual([]);
    expect(config.products).toHaveLength(147);
    expect(config.products.every((product) => product.customerChoices.length === 0)).toBe(true);
  });

  it("applyDefaultCatalogSeeding is a no-op once the marker is set", () => {
    const config = cleanProductionState().config;
    expect(applyDefaultCatalogSeeding(config)).toBe(config);
  });
});

describe("dashboard choice logic", () => {
  it("validates library edits in plain Arabic", () => {
    expect(choiceGroupErrors(defaultChoiceGroups())).toEqual([]);
    const broken = defaultChoiceGroups();
    broken[0].name = " ";
    broken[0].values[0].label = "";
    broken[0].values[1].priceDelta = "abc";
    broken[3].values[0].quantity = 0;
    broken[1].defaultValueId = "missing";
    const errors = choiceGroupErrors(broken);
    expect(errors.length).toBeGreaterThanOrEqual(5);
    expect(errors.join(" ")).toContain("يُأكد على واتساب");
  });

  it("summarizes what the customer sees, including seeded price additions", () => {
    const config = cleanProductionState().config;
    const cards = config.products.find((product) => product.id === "business-cards")!;
    const shown = resolveCustomerChoices(config, cards);
    expect(shown).toHaveLength(4);
    const first = (index: number) => shown[index].values.find((value) => value.id === shown[index].defaultValueId) ?? shown[index].values[0];
    expect(shown[0].name).toBe("ورق الكروت");
    expect(first(0).label).toBe("كوشيه 300 جرام");
    expect(first(1).label).toBe("بدون سيلوفان");
  });

  it("saves the library through the section API with cascade + markers", async () => {
    const { sections, updateSection, configVersion } = await import(
      "../src/lib/admin"
    );
    expect(sections).toContain("choiceGroups");
    const config = cleanProductionState().config;
    config.choiceLibraryInitialized = false;
    const owner: Staff = {
      id: "00000000-0000-4000-8000-000000000001",
      name: "المالك",
      role: "owner",
      permissions: ["catalog"],
      active: true,
    };
    fixture.state = {
      config,
      staff: [owner],
      orders: [],
      quotations: [],
      uploads: [],
      audit: [],
      priceHistory: [],
    } satisfies Partial<State>;

    // Delete the paper group and the gloss value: assignments and overrides
    // must cascade instead of breaking the save.
    const groups = structuredClone(config.choiceGroups)
      .filter((group) => group.id !== "paper-type")
      .map((group) =>
        group.id === "protection"
          ? {
              ...group,
              values: group.values.filter(
                (value) => value.id !== "gloss-lamination",
              ),
            }
          : group,
      );
    await updateSection(owner, "choiceGroups", groups, configVersion(config));
    const saved = (fixture.state as State).config;
    expect(saved.choiceLibraryInitialized).toBe(true);
    expect(saved.choiceGroups.some((group) => group.id === "paper-type")).toBe(false);
    expect(
      saved.products.every((product) =>
        product.customerChoices.every(
          (assignment) => assignment.groupId !== "paper-type",
        ),
      ),
    ).toBe(true);
    const cards = saved.products.find((product) => product.id === "business-cards")!;
    expect(cards.customerChoices.map((a) => a.groupId)).toEqual([
      "card-paper", "protection", "sides", "quantity",
    ]);
    expect(cards.customerChoicesInitialized).toBe(true);

    // A product save marks choices initialized even with an empty list, so
    // seeding never re-adds assignments behind the owner's back.
    const products = structuredClone(saved.products).map((product) =>
      product.id === "business-cards"
        ? { ...product, customerChoices: [], customerChoicesInitialized: false }
        : product,
    );
    await updateSection(owner, "products", products, configVersion(saved));
    const afterProducts = (fixture.state as State).config;
    expect(
      afterProducts.products.find((product) => product.id === "business-cards"),
    ).toMatchObject({ customerChoices: [], customerChoicesInitialized: true });
  });
});

describe("discoverability", () => {
  it("puts product images in the sitemap and OG/Twitter metadata", () => {
    const config: ShopConfig = cleanProductionState().config;
    const entries = sitemapEntries(config, "https://www.matba3ty.store");
    const rollUp = entries.find(
      (entry) => entry.url === "https://www.matba3ty.store/products/printing-roll-up",
    )!;
    expect(rollUp.images).toEqual([
      "https://www.matba3ty.store/shop/roll-up-banner-printing-egypt-main.webp",
      "https://www.matba3ty.store/shop/roll-up-banner-printing-egypt-detail.webp",
      "https://www.matba3ty.store/shop/roll-up-banner-printing-egypt-size.webp",
    ]);
    const thankYou = entries.find((entry) =>
      entry.url.endsWith("/products/thank-you"),
    )!;
    expect(thankYou.images).toEqual([
      "https://www.matba3ty.store/shop/thank-you-cards-printing-egypt-main.webp",
      "https://www.matba3ty.store/shop/thank-you-cards-printing-egypt-detail.webp",
      "https://www.matba3ty.store/shop/thank-you-cards-printing-egypt-size.webp",
    ]);
    // English competitor pages carry the same images.
    const rollUpEn = entries.find((entry) =>
      entry.url.endsWith("/en/products/printing-roll-up"),
    )!;
    expect(rollUpEn.images).toEqual(rollUp.images);

    const listing = publicCatalog(config).inquiries.find(
      (item) => item.id === "printing-roll-up",
    )!;
    const info = productInfo(listing, listing.description);
    expect(JSON.stringify(info.openGraph?.images)).toContain("roll-up-banner-printing-egypt-main.webp");
    expect(JSON.stringify(info.twitter?.images)).toContain("roll-up-banner-printing-egypt-main.webp");
  });
});
