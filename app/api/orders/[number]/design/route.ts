import crypto from "node:crypto";
import { rejectUntrustedOrigin } from "@/lib/api-origin-guard";
import { getCurrentUser } from "@/lib/auth";
import { getOrderByNumber } from "@/lib/orders";
import { hasOrderAccess } from "@/lib/order-access";
import { run } from "@/lib/db";
import { nowIso } from "@/lib/db";
import { saveUploads, uploadPath } from "@/lib/uploads";
import fs from "node:fs/promises";
import { jsonError } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ number: string }> },
) {
  const blocked = rejectUntrustedOrigin(request);
  if (blocked) return blocked;

  const { number } = await params;
  const order = getOrderByNumber(number.toUpperCase());
  if (!order) return jsonError("الطلب غير موجود", 404);

  const user = await getCurrentUser();
  const allowed =
    Boolean(user) || (await hasOrderAccess(order.id, order.access_token_hash));
  if (!allowed) return jsonError("غير مصرح", 403);

  let data: FormData;
  try {
    data = await request.formData();
  } catch {
    return jsonError("طلب غير صالح", 400);
  }
  const files = data
    .getAll("files")
    .filter((item): item is File => item instanceof File && item.size > 0);
  const upload = await saveUploads(files);
  if ("error" in upload) return jsonError(upload.error, 400);
  if (upload.saved.length === 0) return jsonError("لم يتم اختيار ملفات", 400);

  const created: string[] = [];
  try {
    for (const file of upload.saved) {
      const id = crypto.randomUUID();
      run(
        `INSERT INTO attachments
          (id, order_id, original_name, stored_name, mime, size, sha256, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        order.id,
        file.originalName,
        file.storedName,
        file.mime,
        file.size,
        file.sha256,
        nowIso(),
      );
      created.push(id);
    }
    run(
      `UPDATE order_items SET design_file_id = ?
       WHERE id = (SELECT id FROM order_items WHERE order_id = ? ORDER BY created_at ASC LIMIT 1)`,
      created[0],
      order.id,
    );
  } catch {
    await Promise.all(
      upload.saved.map((file) =>
        fs.unlink(uploadPath(file.storedName)).catch(() => undefined),
      ),
    );
    return jsonError("تعذر حفظ المرفقات", 500);
  }

  return Response.json({ ok: true, count: created.length });
}
