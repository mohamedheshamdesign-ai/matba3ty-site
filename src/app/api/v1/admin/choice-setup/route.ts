import { z } from "zod";
import { applyChoiceSetup } from "@/lib/admin";
import { handle, json } from "@/lib/http";
import { readPriceSheet } from "@/lib/price-sheet";
import { revalidateShop } from "@/lib/revalidate-shop";
import { guardOrigin, HttpError, staff } from "@/lib/security";

const picksSchema = z.array(z.object({
  id: z.string().min(1).max(70), answers: z.record(z.string().max(70), z.string().max(70)),
})).min(1).max(200);

/** The owner's price file, read for a look, or read again and saved together
 * with the products they ticked. The file itself is never stored. */
export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const person = await staff("catalog");
    if (Number(request.headers.get("content-length") || 0) > 3 * 1024 * 1024)
      throw new HttpError(413, "حجم الملف أكبر من المسموح.");
    const form = await request.formData();
    const file = form.get("file");
    if (file instanceof File && file.size > 2 * 1024 * 1024)
      throw new HttpError(400, "اختار ملف XLSX أقل من 2 ميجا.");
    const sheet = file instanceof File ? await readPriceSheet(Buffer.from(await file.arrayBuffer())) : undefined;
    if (!form.has("picks")) {
      if (!sheet) throw new HttpError(400, "اختار ملف التسعير الأول.");
      return json(sheet);
    }
    let raw: unknown;
    try { raw = JSON.parse(String(form.get("picks"))); } catch { throw new HttpError(400, "راجع المنتجات اللي علّمت عليها."); }
    const saved = await applyChoiceSetup(person, picksSchema.parse(raw), z.string().length(64).parse(form.get("version")), sheet);
    revalidateShop();
    return json(saved);
  });
}
