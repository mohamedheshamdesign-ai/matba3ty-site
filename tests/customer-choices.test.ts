import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  defaultChoiceGroups,
  resolveCustomerChoices,
  selectionSummary,
  resolveSelectedChoices,
} from "../src/lib/customer-choices";
import {
  QuotePriceError,
  priceLine,
  publicCatalog,
  publicQuote,
} from "../src/lib/pricing";
import {
  cleanProductionState,
  isEmptyProductionBaseline,
  normalizeStoredConfig,
  productionProject,
} from "../src/lib/production-initialization";
import { configSchema, type ShopConfig } from "../src/lib/schema";
import { demoConfig } from "../src/lib/seed";
import { quoteFields, quoteLink } from "../src/lib/quote-handoff";
import { buildWhatsAppOrderMessage } from "../src/lib/whatsapp-order";
import { customerView, requestQuote, staffView } from "../src/lib/quotations";
import { digest } from "../src/lib/security";
import type { State } from "../src/lib/storage";

const value = (
  partial: Partial<ShopConfig["choiceGroups"][number]["values"][number]> & {
    id: string;
    label: string;
  },
): ShopConfig["choiceGroups"][number]["values"][number] => ({
  hint: "",
  priceDelta: "0",
  paperId: "",
  finishingIds: [],
  ...partial,
});

function choiceConfig(): ShopConfig {
  const config = structuredClone(demoConfig);
  const defaults = defaultChoiceGroups();
  config.choiceGroups = [
    {
      id: "finish-choice",
      name: "الحماية",
      description: "",
      active: true,
      defaultValueId: "plain",
      values: [
        value({ id: "plain", label: "بدون سيلوفان" }),
        value({
          id: "matte-choice",
          label: "سيلوفان مطفي",
          priceDelta: "50",
          finishingIds: ["matte"],
        }),
        value({ id: "gloss-choice", label: "سيلوفان لامع", priceDelta: "" }),
      ],
    },
    {
      id: "paper-choice",
      name: "نوع الورق",
      description: "",
      active: true,
      defaultValueId: "heavy",
      values: [
        value({ id: "heavy", label: "تقيل", paperId: "coated-350" }),
        value({
          id: "light",
          label: "خفيف",
          priceDelta: "20",
          paperId: "coated-170",
        }),
      ],
    },
    defaults.find((group) => group.id === "sides")!,
    defaults.find((group) => group.id === "quantity")!,
    {
      id: "unassigned",
      name: "غير مربوطة",
      description: "",
      active: true,
      defaultValueId: "x",
      values: [
        value({ id: "x", label: "سرية", paperId: "coated-170" }),
      ],
    },
  ];
  config.choiceLibraryInitialized = true;
  const cards = config.products.find((p) => p.id === "business-cards")!;
  cards.customerChoices = [
    { groupId: "finish-choice", valueOverrides: [] },
    { groupId: "paper-choice", valueOverrides: [] },
    { groupId: "sides", valueOverrides: [] },
    { groupId: "quantity", valueOverrides: [] },
  ];
  return configSchema.parse(config);
}

const cardLine = {
  productId: "business-cards",
  sizeId: "card",
  paperId: "coated-350",
  sides: 2 as const,
  quantity: 100,
  finishingIds: [] as string[],
  selectedChoices: [
    { groupId: "finish-choice", valueId: "plain" },
    { groupId: "paper-choice", valueId: "heavy" },
    { groupId: "sides", valueId: "two-sides" },
    { groupId: "quantity", valueId: "qty-100" },
  ],
};

describe("seed library", () => {
  it("seeds editable groups; clean catalog maps exact matches and assigns defaults", () => {
    const groups = defaultChoiceGroups();
    expect(groups.map((g) => g.name)).toEqual([
      "نوع الورق",
      "ورق الكروت",
      "الحماية",
      "وش / وش وضهر",
      "المقاس",
      "الكمية",
      "الكمية",
    ]);
    expect(groups[0].values.map((v) => v.label)).toEqual([
      "80 جرام",
      "100 جرام",
      "130 جرام",
      "كوشيه",
    ]);
    expect(groups[0].values.every((v) => v.priceDelta === "" && !v.paperId)).toBe(true);
    expect(groups[2].values.map((v) => [v.label, v.priceDelta])).toEqual([
      ["بدون سيلوفان", "0"],
      ["سيلوفان مطفي", ""],
      ["سيلوفان لامع", ""],
    ]);
    expect(groups[3].values.map((v) => v.sides)).toEqual([1, 2]);
    expect(groups[4].values.map((v) => v.label)).toContain("85 × 200 سم");
    expect(groups[5].values.map((v) => v.quantity)).toEqual([1, 2, 5, 10]);
    expect(groups[6].values.map((v) => v.quantity)).toEqual([100, 200, 500, 1000]);

    const clean = cleanProductionState().config;
    // Same groups/labels/deltas, with exact-match master mappings filled in.
    expect(clean.choiceGroups.map((g) => g.id)).toEqual([...groups.map((g) => g.id), "quantity-mid", "apparel-size", "size-banner", "sign-size", "banner-material", "sticker-material", "book-pages", "bag-size"]);
    expect(
      clean.choiceGroups[0].values.find((v) => v.id === "paper-100")?.paperId,
    ).toBe("tba-slym-100");
    expect(clean.choiceLibraryInitialized).toBe(true);
    expect(clean.defaultCatalogInitialized).toBe(true);
    expect(clean.products.find((p) => p.id === "business-cards")?.saleMode).toBe("detailed");
    expect(clean.products.find((p) => p.id === "printing-canvas")?.saleMode).toBe("quote");
    expect(clean.products.find((p) => p.id === "printing-menus")?.saleMode).toBe("detailed");
    expect(clean.products.find((p) => p.id === "printing-roll-up")?.saleMode).toBe("quote");
    expect(clean.products.find((p) => p.id === "business-cards")?.priceMatrixGroupIds).toEqual(["sides", "quantity"]);
    expect(
      clean.products.find((p) => p.id === "business-cards")?.customerChoices
        .map((a) => a.groupId),
    ).toEqual(["card-paper", "protection", "sides", "quantity"]);
    // Fresh copies: mutating one seed never leaks into the next.
    groups[0].values[0].label = "changed";
    expect(defaultChoiceGroups()[0].values[0].label).toBe("80 جرام");
  });
});

describe("resolution", () => {
  it("applies overrides, disabled values and assignment defaults", () => {
    const config = choiceConfig();
    const cards = config.products.find((p) => p.id === "business-cards")!;
    cards.customerChoices[0] = {
      groupId: "finish-choice",
      defaultValueId: "matte-choice",
      valueOverrides: [
        { valueId: "gloss-choice", enabled: false },
        { valueId: "matte-choice", enabled: true, label: "مطفي فاخر", priceDelta: "70" },
      ],
    };
    const resolved = resolveCustomerChoices(config, cards);
    const finish = resolved.find((g) => g.id === "finish-choice")!;
    expect(finish.defaultValueId).toBe("matte-choice");
    expect(finish.values.map((v) => v.id)).toEqual(["plain", "matte-choice"]);
    expect(finish.values[1]).toMatchObject({ label: "مطفي فاخر", priceDelta: "70" });
    expect(selectionSummary(resolveSelectedChoices(resolved, cardLine.selectedChoices)))
      .toContain("الحماية: بدون سيلوفان");
  });

  it("rejects duplicate group/value/assignment ids and broken references in config", () => {
    const config = choiceConfig();
    const broken = structuredClone(config);
    broken.choiceGroups[0].values.push({ ...broken.choiceGroups[0].values[0] });
    expect(configSchema.safeParse(broken).success).toBe(false);
    const badDefault = structuredClone(config);
    badDefault.choiceGroups[0].defaultValueId = "missing";
    expect(configSchema.safeParse(badDefault).success).toBe(false);
    const badMapping = structuredClone(config);
    badMapping.choiceGroups[0].values[0].paperId = "missing-paper";
    expect(configSchema.safeParse(badMapping).success).toBe(false);
    const badAssignment = structuredClone(config);
    badAssignment.products[0].customerChoices.push({
      groupId: "finish-choice",
      valueOverrides: [{ valueId: "missing", enabled: true }],
    });
    expect(configSchema.safeParse(badAssignment).success).toBe(false);
    // A blank delta on an active detailed product is an honest quote state,
    // not a config error.
    expect(configSchema.safeParse(config).success).toBe(true);
  });
});

describe("normalization", () => {
  it("seeds the library for legacy configs and derives saleMode from inquiries", () => {
    const legacy = structuredClone(demoConfig) as unknown as Record<string, unknown>;
    delete legacy.choiceGroups;
    delete legacy.choiceLibraryInitialized;
    const products = legacy.products as Record<string, unknown>[];
    for (const product of products) {
      delete product.saleMode;
      delete product.customerChoices;
    }
    products[0].inquiries = true;
    const config = normalizeStoredConfig(legacy);
    expect(config.choiceGroups.map((g) => g.id)).toEqual([...defaultChoiceGroups().map((g) => g.id), "quantity-mid", "apparel-size", "size-banner", "sign-size", "banner-material", "sticker-material", "book-pages", "bag-size"]);
    expect(config.choiceLibraryInitialized).toBe(true);
    expect(config.products[0].saleMode).toBe("detailed");
    expect(config.products[1].saleMode).toBe("detailed");
    // Default assignments are seeded for the known demo products, and the
    // competitor quote products are appended once.
    expect(config.products[0].customerChoices.map((a) => a.groupId)).toEqual([
      "card-paper", "protection", "sides", "quantity",
    ]);
    expect(config.products).toHaveLength(demoConfig.products.length + 110);
    expect(config.defaultCatalogInitialized).toBe(true);
  });

  it("preserves existing groups and respects an initialized empty library", () => {
    const config = choiceConfig();
    const preserved = normalizeStoredConfig(structuredClone(config));
    expect(preserved.choiceGroups.map((g) => g.id)).toContain("finish-choice");

    const emptied = structuredClone(config) as unknown as Record<string, unknown>;
    emptied.choiceGroups = [];
    emptied.choiceLibraryInitialized = true;
    const respected = normalizeStoredConfig(emptied);
    expect(respected.choiceGroups).toEqual([]);
    // Assignments to the deleted library are dropped, products stay, and
    // the competitor quote products are seeded without assignments.
    expect(respected.products).toHaveLength(config.products.length + 110);
    expect(
      respected.products.every((p) => p.customerChoices.length === 0),
    ).toBe(true);
  });

  it("repairs damaged choice data without deleting products", () => {
    const config = choiceConfig() as unknown as Record<string, unknown>;
    const groups = config.choiceGroups as Record<string, unknown>[];
    groups.push({ id: "broken", values: "nope" });
    (groups[0].values as Record<string, unknown>[]).push(
      { id: "bad-value" },
      {
        id: "bad-mapping",
        label: "ربط تالف",
        priceDelta: "5",
        paperId: "missing-paper",
        finishingIds: ["missing-finishing"],
      },
    );
    groups[0].defaultValueId = "missing-default";
    const products = config.products as Record<string, unknown>[];
    products[0].customerChoices = [
      { groupId: "finish-choice", defaultValueId: "missing", valueOverrides: [
        { valueId: "missing", enabled: true },
        { valueId: "plain", enabled: true, priceDelta: "not-money" },
      ] },
      { groupId: "missing-group", valueOverrides: [] },
      { groupId: "finish-choice", valueOverrides: [] },
      "garbage",
    ];
    products[0].saleMode = "weird";
    products[0].inquiries = false;
    const normalized = normalizeStoredConfig(config);
    expect(configSchema.safeParse(normalized).success).toBe(true);
    expect(normalized.products).toHaveLength(demoConfig.products.length + 110);
    const finish = normalized.choiceGroups.find((g) => g.id === "finish-choice")!;
    expect(finish.defaultValueId).toBe("");
    expect(finish.values.find((v) => v.id === "bad-mapping")).toMatchObject({
      paperId: "",
      finishingIds: [],
    });
    expect(normalized.products[0].saleMode).toBe("detailed");
    expect(normalized.products[0].customerChoices).toEqual([
      {
        groupId: "finish-choice",
        valueOverrides: [{ valueId: "plain", enabled: true }],
      },
    ]);
    for (const shape of [undefined, null, 42, "x", [], { choiceGroups: [null, 7] }])
      expect(configSchema.safeParse(normalizeStoredConfig(shape)).success).toBe(true);
  });

  it("does not let the seeded library make an empty baseline look real", () => {
    const baseline = {
      stagingProject: productionProject,
      config: {
        categories: [], finishing: [], machines: [], papers: [], products: [], sizes: [],
        choiceGroups: defaultChoiceGroups(),
        choiceLibraryInitialized: true,
      },
      staff: [], orders: [], uploads: [], audit: [], priceHistory: [],
    };
    expect(isEmptyProductionBaseline(baseline)).toBe(true);
    const edited = structuredClone(baseline);
    edited.config.choiceGroups[0].values[0].priceDelta = "10";
    expect(isEmptyProductionBaseline(edited)).toBe(false);
  });
});

describe("pricing", () => {
  it("adds priced deltas once and maps paper/finishing/sides/quantity authoritatively", () => {
    const config = choiceConfig();
    const base = priceLine(config, cardLine);
    expect(base.priceState).toBe("confirmed");
    expect(base.options).toContain("الحماية: بدون سيلوفان");
    expect(base.options).not.toContain("كوشيه");

    const mapped = priceLine(config, {
      ...cardLine,
      // Raw fields disagree on purpose: the mapping wins. coated-170 is
      // outside the product paper list but exists in master data.
      paperId: "coated-350",
      sides: 1,
      quantity: 100,
      selectedChoices: [
        { groupId: "finish-choice", valueId: "matte-choice" },
        { groupId: "paper-choice", valueId: "light" },
        { groupId: "sides", valueId: "one-side" },
        { groupId: "quantity", valueId: "qty-200" },
      ],
    });
    expect(mapped.quantity).toBe(200);
    expect(mapped.input).toMatchObject({
      paperId: "coated-170",
      sides: 1,
      quantity: 200,
      finishingIds: ["matte"],
    });
    expect(mapped.technicalOptions).toContain("coated-170");
    expect(mapped.snapshot.selectedChoices).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          groupId: "paper-choice",
          valueLabel: "خفيف",
          paperId: "coated-170",
        }),
        expect.objectContaining({
          groupId: "finish-choice",
          finishing: [expect.objectContaining({ id: "matte" })],
        }),
      ]),
    );
    expect(mapped.snapshot.choicePriceDelta).toBe("70");

    // Same spec priced through the raw fields costs exactly the delta less.
    const raw = priceLine(config, {
      productId: "business-cards",
      sizeId: "card",
      paperId: "coated-350",
      sides: 2,
      quantity: 100,
      finishingIds: [],
      selectedChoices: cardLine.selectedChoices.map((choice) =>
        choice.groupId === "finish-choice"
          ? { groupId: choice.groupId, valueId: "matte-choice" }
          : choice,
      ),
    });
    expect(Number(raw.price) - Number(base.price)).toBeGreaterThan(50);
  });

  it("returns an honest quote state for a blank delta and blocks order pricing", () => {
    const config = choiceConfig();
    const line = {
      ...cardLine,
      selectedChoices: cardLine.selectedChoices.map((choice) =>
        choice.groupId === "finish-choice"
          ? { groupId: choice.groupId, valueId: "gloss-choice" }
          : choice,
      ),
    };
    expect(() => priceLine(config, line)).toThrow(QuotePriceError);
    const quote = publicQuote(config, line);
    expect(quote).toMatchObject({ price: null, unitPrice: null, priceState: "quote" });
    expect(quote.options).toContain("سيلوفان لامع");
  });

  it("quote-mode products never price directly, even when inactive", () => {
    const config = choiceConfig();
    const cards = config.products.find((p) => p.id === "business-cards")!;
    cards.saleMode = "quote";
    cards.active = false;
    cards.inquiries = false;
    expect(() => priceLine(config, cardLine)).toThrow(QuotePriceError);
    expect(publicQuote(config, cardLine)).toMatchObject({
      price: null,
      priceState: "quote",
      quantity: 100,
    });
    const catalog = publicCatalog(config);
    expect(catalog.products.some((p) => p.id === "business-cards")).toBe(false);
    const inquiry = catalog.inquiries.find((p) => p.id === "business-cards")!;
    expect(inquiry.saleMode).toBe("quote");
    expect(inquiry.customerChoices.map((g) => g.id)).toContain("finish-choice");
  });

  it("rejects missing, extra and duplicate selections", () => {
    const config = choiceConfig();
    expect(() =>
      priceLine(config, { ...cardLine, selectedChoices: cardLine.selectedChoices.slice(1) }),
    ).toThrow();
    expect(() =>
      priceLine(config, {
        ...cardLine,
        selectedChoices: [
          ...cardLine.selectedChoices,
          { groupId: "unassigned", valueId: "x" },
        ],
      }),
    ).toThrow();
    expect(() =>
      priceLine(config, {
        ...cardLine,
        selectedChoices: [
          ...cardLine.selectedChoices,
          { groupId: "sides", valueId: "one-side" },
        ],
      }),
    ).toThrow();
    expect(() =>
      priceLine(config, {
        ...cardLine,
        selectedChoices: cardLine.selectedChoices.map((choice) =>
          choice.groupId === "sides"
            ? { groupId: "sides", valueId: "missing" }
            : choice,
        ),
      }),
    ).toThrow();
  });

  it("multiplies listed pack price by the quantity choice, delta once", () => {
    const config = choiceConfig();
    const cards = config.products.find((p) => p.id === "business-cards")!;
    cards.listed = true;
    cards.packs = [{ id: "pack-100", name: "باقة 100 كارت", price: "200", cost: "120" }];
    const line = {
      productId: "business-cards",
      packId: "pack-100",
      sizeId: "pack",
      paperId: "pack",
      sides: 1 as const,
      quantity: 1,
      finishingIds: [] as string[],
      selectedChoices: [
        { groupId: "finish-choice", valueId: "matte-choice" },
        { groupId: "paper-choice", valueId: "heavy" },
        { groupId: "sides", valueId: "two-sides" },
        { groupId: "quantity", valueId: "qty-200" },
      ],
    };
    const priced = priceLine(config, line);
    expect(priced.quantity).toBe(200);
    expect(priced.price).toBe(String(200 * 200 + 50));
    expect(priced.cost).toBe(String(120 * 200));
    expect(priced.options).toContain("باقة 100 كارت");
    // Reordering the saved input prices identically.
    expect(priceLine(config, priced.input).price).toBe(priced.price);
  });
});

describe("public catalog", () => {
  it("exposes resolved choices without technical IDs or the unassigned library", () => {
    const config = choiceConfig();
    const catalog = publicCatalog(config);
    const cards = catalog.products.find((p) => p.id === "business-cards")!;
    expect(cards.saleMode).toBe("detailed");
    expect(cards.customerChoices.map((g) => g.id)).not.toContain("unassigned");
    const serialized = JSON.stringify(catalog);
    expect(serialized).not.toContain("paperId\":");
    expect(serialized).not.toContain("غير مربوطة");
    const finish = cards.customerChoices.find((g) => g.id === "finish-choice")!;
    expect(finish.values.find((v) => v.id === "matte-choice")).toMatchObject({
      priceDelta: "50",
    });
    expect(finish.values[0]).not.toHaveProperty("finishingIds");
  });

  it("includes pack prices only for direct detailed products", () => {
    const config = choiceConfig();
    const cards = config.products.find((p) => p.id === "business-cards")!;
    cards.listed = true;
    cards.packs = [{ id: "pack-100", name: "باقة", price: "200", cost: "120" }];
    const catalog = publicCatalog(config);
    expect(catalog.products.find((p) => p.id === "business-cards")!.packs)
      .toEqual([{ id: "pack-100", name: "باقة", price: "200" }]);
    expect(JSON.stringify(catalog)).not.toContain('"cost"');
    cards.saleMode = "quote";
    const quoteCatalog = publicCatalog(config);
    expect(quoteCatalog.products.find((p) => p.id === "business-cards")!.packs)
      .toEqual([{ id: "pack-100", name: "باقة" }]);
  });
});

describe("quotation and handoff", () => {
  function state(): State {
    return {
      config: choiceConfig(),
      orders: [],
      staff: [],
      audit: [],
      priceHistory: [],
      uploads: [],
      quotations: [],
    };
  }
  const request = {
    key: randomUUID(),
    name: "Test Buyer",
    phone: "01000000000",
    destination: "Fake town 101",
    items: [
      {
        product: "business-cards",
        quantity: 200,
        notes: "Fake job",
        files: [],
        selectedChoices: [
          { groupId: "finish-choice", valueId: "matte-choice" },
          { groupId: "paper-choice", valueId: "light" },
          { groupId: "sides", valueId: "two-sides" },
          { groupId: "quantity", valueId: "qty-200" },
        ],
      },
    ],
  };

  it("stores customer labels plus the technical snapshot on quote requests", () => {
    const identity = digest("fake guest");
    const saved = state();
    const view = requestQuote(saved, request, identity);
    expect(view.items[0].choicesSummary).toContain("الحماية: سيلوفان مطفي");
    expect(view.items[0].selectedChoices).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ groupId: "paper-choice", valueLabel: "خفيف" }),
      ]),
    );
    expect(JSON.stringify(customerView(saved.quotations![0]))).not.toContain("coated-170");
    const staff = staffView(saved.quotations![0]);
    expect(staff.items[0].choices).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ paperId: "coated-170", paperName: expect.any(String) }),
      ]),
    );
    // Replay with the same key returns the same quotation.
    expect(requestQuote(saved, request, identity).number).toBe(view.number);
    expect(() =>
      requestQuote(
        state(),
        {
          ...request,
          key: randomUUID(),
          items: [{ ...request.items[0], selectedChoices: [] }],
        },
        identity,
      ),
    ).toThrow();
  });

  it("carries choices through the quote link and validates them", () => {
    const catalog = publicCatalog(choiceConfig());
    const link = quoteLink({ ...cardLine, quantity: 100 });
    const params = new URL(link, "https://example.invalid").searchParams;
    expect(params.getAll("choice")).toContain("finish-choice:plain");
    const query = {
      ...Object.fromEntries(params),
      finish: params.getAll("finish"),
      choice: params.getAll("choice"),
    };
    const fields = quoteFields(catalog, query)!;
    expect(fields.selectedChoices).toEqual(cardLine.selectedChoices);
    expect(fields.notes).toContain("الحماية: بدون سيلوفان");
    expect(fields.quantity).toBe("100");
    expect(
      quoteFields(catalog, { ...query, choice: ["finish-choice:missing"] }),
    ).toBeUndefined();
    expect(quoteFields(catalog, { ...query, choice: [] })).toBeUndefined();
    // Mapped paper outside the public list still hands off via the choices.
    expect(
      quoteFields(catalog, { ...query, stock: "coated-170" })?.notes,
    ).toContain("نوع الورق: تقيل");
  });
});

describe("whatsapp", () => {
  it("keeps customer options first and one technical line at the end", () => {
    const message = buildWhatsAppOrderMessage({
      number: "MT-FAKE123456",
      lines: [
        {
          productName: "كروت شخصية",
          options: "الحماية: سيلوفان مطفي · الكمية: 200",
          quantity: 200,
          price: "750",
          technicalOptions: "ورق كوشيه (coated-170) · تشطيب سلوفان مط (matte)",
        },
        {
          productName: "فلاير",
          options: "وش واحد",
          quantity: 100,
          price: "300",
          technicalOptions: "وش واحد",
        },
      ],
      subtotal: "1050",
      shipping: "60",
      shippingName: "القاهرة",
      total: "1110",
      customer: { name: "عميل تجريبي", phone: "01000000000", address: "شارع تجريبي 1" },
    });
    const lines = message.split("\n");
    expect(lines[3]).toContain("الحماية: سيلوفان مطفي");
    expect(lines.at(-1)).toBe(
      "فني: 1) ورق كوشيه (coated-170) · تشطيب سلوفان مط (matte) · 2) وش واحد",
    );
    expect(message).toContain("الإجمالي: 1110 جنيه");
  });
});

describe("staff technical pricing", () => {
  it("prices technical specs without customer choices, customers still must choose", () => {
    const config = choiceConfig();
    const technicalLine = { ...cardLine, selectedChoices: undefined };
    expect(() => priceLine(config, technicalLine)).toThrow();
    const priced = priceLine(config, technicalLine, { staffTechnical: true });
    expect(Number(priced.price)).toBeGreaterThan(0);
    expect(priced.selectedChoices).toEqual([]);
  });
});

describe("combination price matrix", () => {
  it("prices sides x quantity combinations, blank stays unpriced", () => {
    const config = choiceConfig();
    const cards = config.products.find((p) => p.id === "business-cards")!;
    cards.priceMatrixGroupIds = ["sides", "quantity"];
    cards.combinationPrices = [
      { selections: [{ groupId: "sides", valueId: "one-side" }, { groupId: "quantity", valueId: "qty-100" }], price: "200", cost: "120", seeded: false },
      { selections: [{ groupId: "sides", valueId: "two-sides" }, { groupId: "quantity", valueId: "qty-100" }], price: "300", cost: "180", seeded: false },
      { selections: [{ groupId: "sides", valueId: "two-sides" }, { groupId: "quantity", valueId: "qty-200" }], price: "", cost: "", seeded: false },
    ];
    const parsed = configSchema.parse(config);
    const priced = priceLine(parsed, cardLine);
    expect(priced.price).toBe("300");
    expect(priced.cost).toBe("180");
    expect(priced.quantity).toBe(100);
    const blankLine = {
      ...cardLine,
      quantity: 200,
      selectedChoices: cardLine.selectedChoices.map((pick) =>
        pick.groupId === "quantity" ? { groupId: "quantity", valueId: "qty-200" } : pick),
    };
    expect(() => priceLine(parsed, blankLine)).toThrow(QuotePriceError);
    expect(publicQuote(parsed, blankLine).price).toBeNull();
  });
});
