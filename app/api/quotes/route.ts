import fs from "node:fs/promises";
import { rejectUntrustedOrigin } from "@/lib/api-origin-guard";
import { getProductById } from "@/lib/catalog";
import { grantQuoteAccess } from "@/lib/order-access";
import { addQuoteAttachment, createQuote } from "@/lib/quotes";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { saveUploads, uploadPath } from "@/lib/uploads";
import { formString, isValidEmail, jsonError } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = rejectUntrustedOrigin(request);
  if (blocked) return blocked;

  const limit = rateLimit(`quote:${clientIp(request.headers)}`, 5, 10 * 60_000);
  if (!limit.ok) {
    return jsonError("محاولات كثيرة. انتظر قليلاً ثم حاول مرة أخرى.", 429);
  }

  let data: FormData;
  try {
    data = await request.formData();
  } catch {
    return jsonError("طلب غير صالح", 400);
  }

  const name = formString(data, "name", 120);
  const phone = formString(data, "phone", 30);
  const email = formString(data, "email", 254);
  const notes = formString(data, "notes", 4000);
  const productId = formString(data, "productId", 100);
  const productNameRaw = formString(data, "productName", 160);

  if (!isValidEmail(email)) {
    return jsonError("البريد الإلكتروني غير صالح", 400, { field: "email" });
  }

  const product = productId ? getProductById(productId) : undefined;
  const productName = product?.name_ar || productNameRaw || "طلب طباعة مخصص";

  const files = data
    .getAll("files")
    .filter((item): item is File => item instanceof File && item.size > 0);
  const upload = await saveUploads(files);
  if ("error" in upload) {
    return jsonError(upload.error, 400);
  }

  const result = createQuote({
    customerName: name,
    phone,
    email: email || undefined,
    productId: product?.id,
    productName,
    config: productId ? { productId } : {},
    notes,
  });

  if (!result.ok) {
    await Promise.all(
      upload.saved.map((file) =>
        fs.unlink(uploadPath(file.storedName)).catch(() => undefined),
      ),
    );
    return jsonError(
      result.error,
      400,
      result.field ? { field: result.field } : undefined,
    );
  }

  try {
    for (const file of upload.saved) {
      addQuoteAttachment({ quoteId: result.quote.id, ...file });
    }
  } catch {
    await Promise.all(
      upload.saved.map((file) =>
        fs.unlink(uploadPath(file.storedName)).catch(() => undefined),
      ),
    );
    return jsonError("تعذر حفظ المرفقات. حاول مرة أخرى.", 500);
  }

  await grantQuoteAccess(result.quote.id, result.accessToken);
  return Response.json(
    { ok: true, number: result.quote.number },
    { status: 201, headers: { "cache-control": "no-store" } },
  );
}
