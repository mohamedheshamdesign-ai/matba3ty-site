import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cleanProductionState, normalizeStoredConfig } from "../src/lib/production-initialization";
import {
  applyWorkbook20261224,
  workbookFinishing,
  workbookPapers,
  workbookPriceTables,
} from "../src/lib/workbook-20261224";

const read = (path: string) => readFileSync(path, "utf8");

describe("owner workbook import 2026-12-24", () => {
  it("imports master costs and price tables once, preliminary only", () => {
    const config = cleanProductionState().config;
    expect(config.workbook20261224Applied).toBe(true);
    expect(config.priceTables).toHaveLength(15);
    const flyers = config.priceTables.find((table) => table.id === "wb-flyers-single");
    expect(flyers?.rows[0].cells).toContain("1227");
    // #DIV/0! cells in the workbook stay honestly blank.
    expect(flyers?.rows[0].cells[0]).toBe("");
    const couche300 = config.papers.find((paper) => paper.id === "kwshyh-slym-300");
    expect(couche300?.pricePerUnit).toBe("10.9");
    // Approved bases are untouched by the import.
    const cards = config.products.find((product) => product.id === "business-cards");
    expect(cards?.combinationPrices.some((entry) => entry.price === "200")).toBe(true);
    const flyerProduct = config.products.find((product) => product.id === "flyers");
    expect(flyerProduct?.combinationPrices.some((entry) => entry.price === "250")).toBe(true);
  });

  it("never overwrites owner-entered prices and is idempotent", () => {
    const config = cleanProductionState().config;
    const edited = structuredClone(config);
    edited.workbook20261224Applied = false;
    const paper = edited.papers.find((item) => item.id === "kwshyh-slym-300")!;
    paper.pricePerUnit = "99";
    edited.priceTables = edited.priceTables.filter((table) => table.id !== "wb-menus-single");
    const merged = applyWorkbook20261224(edited);
    expect(merged.papers.find((item) => item.id === "kwshyh-slym-300")?.pricePerUnit).toBe("99");
    expect(merged.priceTables.some((table) => table.id === "wb-menus-single")).toBe(true);
    expect(applyWorkbook20261224(merged)).toBe(merged);
  });

  it("stored legacy config gains the workbook tables via normalize", () => {
    const legacy = structuredClone(cleanProductionState().config) as unknown as Record<string, unknown>;
    delete legacy.priceTables;
    legacy.workbook20261224Applied = false;
    const normalized = normalizeStoredConfig(legacy);
    expect(normalized.priceTables.length).toBeGreaterThan(0);
    expect(normalized.workbook20261224Applied).toBe(true);
  });

  it("workbook data is complete and flagged where unclear", () => {
    expect(workbookPapers.length).toBe(31);
    expect(workbookFinishing.length).toBe(35);
    expect(workbookPriceTables.reduce((sum, table) => sum + table.rows.length, 0)).toBe(203);
    const source = read("src/lib/workbook-20261224.ts");
    expect(source).toContain("PRELIMINARY");
    expect(source).toContain("unit is not stated");
  });
});

describe("dashboard tables round", () => {
  it("every main dashboard screen is a table with a 3-dot row menu", () => {
    for (const file of [
      "src/components/admin.tsx",
      "src/components/product-manager.tsx",
      "src/components/customer-choices-editor.tsx",
      "src/components/lead-list.tsx",
      "src/components/staff-accounts.tsx",
      "src/components/price-tables.tsx",
    ]) {
      const source = read(file);
      expect(source, file).toContain("admin-table");
      expect(source, file).toContain("RowMenu");
      expect(source, file).not.toContain("AdminModal");
    }
    // The price review is a table too; its two actions are plain buttons.
    expect(read("src/components/price-center.tsx")).toContain("admin-table");
  });

  it("price tables screen keeps preliminary honesty and inline cells", () => {
    const screen = read("src/components/price-tables.tsx");
    expect(screen).toContain("مبدئية");
    expect(screen).toContain("cell-input");
    expect(screen).toContain('section: "priceTables"');
  });

  it("table CSS: calm rows, sticky side list, comfortable touch targets", () => {
    const css = read("src/app/admin.css");
    expect(css).toMatch(/\.admin-table[^{]*\{/);
    expect(css).toContain("position: sticky");
    expect(css).toContain(".row-menu-button { width: 40px; height: 40px;");
    expect(css).toContain("  .row-menu-button { width: 46px; height: 46px; }"); // phones
  });
});
