import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { exportWorkbook, importWorkbook, validateArchive } from "../src/lib/workbook";
import { demoConfig } from "../src/lib/seed";

describe("Excel import safety", () => {
  it('omits shop settings from catalog-only exports',async()=>{
    const book=new ExcelJS.Workbook();
    await book.xlsx.load(await exportWorkbook(demoConfig,false));
    expect(book.getWorksheet('settings')).toBeUndefined();
    expect(book.getWorksheet('products')).toBeDefined();
  });
  it("round-trips decimal strings and nested product rules", async () => {
    const bytes = Buffer.from(await exportWorkbook(demoConfig));
    expect((await importWorkbook(bytes, demoConfig, "papers")).value).toEqual(demoConfig.papers);
    expect((await importWorkbook(bytes, demoConfig, "products")).value).toEqual(demoConfig.products);
    expect((await importWorkbook(bytes, demoConfig, "settings")).value).toEqual(demoConfig.settings);
  });
  it("rejects formulas rather than evaluating or trusting cached results", async () => {
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(await exportWorkbook(demoConfig));
    book.getWorksheet("papers")!.getCell("D2").value = { formula: "1+1", result: 2 };
    await expect(importWorkbook(Buffer.from(await book.xlsx.writeBuffer()), demoConfig, "papers")).rejects.toThrow();
  });
  it("rejects truncated archives and decompression bombs", () => {
    expect(() => validateArchive(Buffer.alloc(0))).toThrow();
    const bytes = Buffer.alloc(60); bytes.writeUInt32LE(0x04034b50, 0); bytes.writeUInt32LE(0x02014b50, 5); bytes.writeUInt32LE(31 * 1024 * 1024, 29);
    expect(() => validateArchive(bytes)).toThrow();
  });
});
