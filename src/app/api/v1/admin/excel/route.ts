import { z } from "zod";
import { handle, json } from "@/lib/http";
import { currentStaff, guardOrigin, HttpError, staff } from "@/lib/security";
import { readState } from "@/lib/storage";
import { allowed, sections, configVersion, updateSection } from "@/lib/admin";
import { revalidateShop } from "@/lib/revalidate-shop";
import { exportWorkbook, importWorkbook } from "@/lib/workbook";
export async function GET() {
  return handle(async () => {
    const actor = await staff("catalog");
    const state = await readState();
    const person = currentStaff(state.staff,actor,'catalog',state.authChanges);
    const bytes = await exportWorkbook(state.config, allowed(person,'settings'));
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="matba3ty-catalog.xlsx"',
        "Cache-Control": "no-store",
      },
    });
  });
}
export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const person = await staff("catalog");
    if (Number(request.headers.get("content-length") || 0) > 3 * 1024 * 1024)
      throw new HttpError(413, "حجم الملف أكبر من المسموح.");
    const form = await request.formData();
    const file = form.get("file");
    const section = z.enum(sections).exclude(["work", "reviews", "starters", "offers"]).parse(form.get("section"));
    if (!(file instanceof File) || file.size > 2 * 1024 * 1024)
      throw new HttpError(400, "اختار ملف XLSX أقل من 2 ميجا.");
    if (section === "settings") await staff("settings");
    const state = await readState();
    const version = z.string().length(64).parse(form.get("version"));
    if (configVersion(state.config) !== version)
      throw new HttpError(409, "حدّث البيانات قبل الاستيراد.");
    const preview = await importWorkbook(
      Buffer.from(await file.arrayBuffer()),
      state.config,
      section,
    );
    if (form.get("apply") === "true") {
      const saved = await updateSection(person, section, preview.value, version);
      revalidateShop();
      return json({ ...saved, rows: preview.rows });
    }
    return json(preview);
  });
}
