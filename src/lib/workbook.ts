import "server-only";
import ExcelJS from "exceljs";
import { configSchema, type ShopConfig } from "./schema";
import { sections, type Section } from "./admin";
import { HttpError } from "./security";

export async function exportWorkbook(config: ShopConfig, includeSettings = true) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Matba3ty";
  for (const section of sections) {
    if (section === 'settings' && !includeSettings) continue;
    const sheet = workbook.addWorksheet(section, {
      views: [{ rightToLeft: true }],
    });
    const records =
      section === "settings" ? [config.settings] : config[section];
    const keys = [...new Set(records.flatMap((record) => Object.keys(record)))].filter(key=>key!=="home");
    sheet.addRow(keys);
    for (const record of records)
      sheet.addRow(
        keys.map((key) => {
          const value = (record as Record<string, unknown>)[key];
          return value === null ? "" : typeof value === "object" ? JSON.stringify(value) : value;
        }),
      );
    sheet.getRow(1).font = { bold: true };
    sheet.columns?.forEach((column) => {
      column.width = 25;
    });
  }
  return workbook.xlsx.writeBuffer();
}
export function validateArchive(bytes: Buffer) {
  if (
    bytes.length < 4 ||
    bytes.length > 2 * 1024 * 1024 ||
    bytes.readUInt32LE(0) !== 0x04034b50
  )
    throw new HttpError(400, "ارفع ملف Excel بصيغة XLSX وحجمه أقل من ٢ ميجا.");
  let expanded = 0;
  let entries = 0;
  for (let index = 0; index + 46 <= bytes.length; index++)
    if (bytes.readUInt32LE(index) === 0x02014b50) {
      expanded += bytes.readUInt32LE(index + 24);
      entries++;
      if (expanded > 30 * 1024 * 1024 || entries > 150)
        throw new HttpError(400, "ملف Excel أكبر من حدود الاستيراد.");
      index +=
        45 +
        bytes.readUInt16LE(index + 28) +
        bytes.readUInt16LE(index + 30) +
        bytes.readUInt16LE(index + 32);
    }
  if (!entries) throw new HttpError(400, "ملف Excel غير صالح.");
}
export async function importWorkbook(
  bytes: Buffer,
  current: ShopConfig,
  section: Section,
) {
  if (bytes.length < 50) throw new HttpError(400, "الملف غير صالح.");
  validateArchive(bytes);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(
    bytes as unknown as Parameters<typeof workbook.xlsx.load>[0],
  );
  const sheet = workbook.getWorksheet(section);
  if (!sheet || sheet.rowCount > 2001 || sheet.columnCount > 40)
    throw new HttpError(400, "ورقة البيانات ناقصة أو أكبر من ٢٠٠٠ صف.");
  const headers: string[] = [];
  sheet.getRow(1).eachCell((cell, column) => {
    if (
      typeof cell.value !== "string" ||
      !/^[a-zA-Z][a-zA-Z0-9]*$/.test(cell.value)
    )
      throw new HttpError(400, "عناوين الأعمدة غير صالحة.");
    headers[column - 1] = cell.value;
  });
  if (new Set(headers).size !== headers.length)
    throw new HttpError(400, "فيه أعمدة مكررة.");
  const records: Record<string, unknown>[] = [];
  sheet.eachRow((row, number) => {
    if (number === 1) return;
    const record: Record<string, unknown> = {};
    headers.forEach((key, index) => {
      let value = row.getCell(index + 1).value;
      if (value !== null && typeof value === "object")
        throw new HttpError(400, `الصف ${number}: الصيغ والروابط مش مسموحة.`);
      if (typeof value === "string" && value.length > 10000)
        throw new HttpError(400, "قيمة أطول من المسموح.");
      if (typeof value === "string" && /^[\[{]/.test(value)) {
        try {
          value = JSON.parse(value);
        } catch {
          throw new HttpError(400, `الصف ${number}: قائمة غير صالحة.`);
        }
      }
      if (
        typeof value === "number" &&
        [
          "pricePerUnit",
          "clickCostPerSheet",
          "setupCost",
          "price",
          "minCharge",
          "fee",
          "minimum",
          "minimumOrder",
          "minJobPrice",
          "whatsapp",
        ].includes(key)
      )
        value = String(value);
      if (key === "gallery" && value === null) return;
      record[key] = value === null || value === "" && ["gsm", "sheetsPerReam"].includes(key) ? (["gsm", "sheetsPerReam"].includes(key) ? null : "") : value;
    });
    records.push(record);
  });
  const value = section === "settings" ? records[0] : records;
  const config = configSchema.parse({ ...current, [section]: value });
  return { value: config[section], rows: records.length };
}
