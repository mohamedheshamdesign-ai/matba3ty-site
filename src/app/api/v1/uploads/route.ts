import { handle, json } from "@/lib/http";
import { guardOrigin, HttpError, rateLimit, session } from "@/lib/security";
import { assemble, chunkSize, savePart, storeUpload } from "@/lib/uploads";
import { digest, staff } from "@/lib/security";
import { z } from "zod";
import { isStaging } from "@/lib/staging";
import { isPrelaunch } from "@/lib/prelaunch";

export async function PUT(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    await rateLimit("parts", 500, 3600);
    const length = Number(request.headers.get("content-length"));
    if (!length || length > chunkSize + 4096)
      throw new HttpError(413, "حجم الجزء غير مناسب.");
    const form = await request.formData();
    const { hash, size, index, name, purpose } = z
      .object({
        hash: z.string().regex(/^[a-f0-9]{64}$/),
        size: z.coerce
          .number()
          .int()
          .min(8)
          .max(20 * chunkSize),
        index: z.coerce.number().int().min(0).max(20),
        name: z.string().min(1).max(255),
        purpose: z.enum(["design", "receipt", "proof"]),
      })
      .parse(Object.fromEntries(form));
    if ((isStaging() || isPrelaunch()) && purpose === "receipt") throw new HttpError(403, "رفع الإيصالات متوقف.");
    const identity =
      purpose === "proof"
        ? digest((await staff("orders")).id)
        : await session(true);
    await rateLimit("upload-parts", 450, 3600, identity);
    if (index === Math.ceil(size / chunkSize)) {
      await rateLimit("upload", 30, 3600, identity);
      return json(
        await storeUpload(
          await assemble(identity, hash, size, name),
          purpose,
          identity,
        ),
        201,
      );
    }
    const file = form.get("file");
    if (
      !(file instanceof File) ||
      file.size !== Math.min(chunkSize, size - index * chunkSize)
    )
      throw new HttpError(400, "راجع الملف.");
    await savePart(identity, hash, index, file);
    return json({ next: index + 1 });
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    await rateLimit("upload-ip", 60, 3600);
    const identity = await session(true);
    await rateLimit("upload", 15, 3600, identity);
    const declared = Number(request.headers.get("content-length") || 0);
    if (declared > 21 * 1024 * 1024 || declared <= 0)
      throw new HttpError(413, "راجع البيانات وحاول تاني.");
    const form = await request.formData();
    const file = form.get("file");
    const purpose = form.get("purpose");
    if ((isStaging() || isPrelaunch()) && purpose === "receipt") throw new HttpError(403, "رفع الإيصالات متوقف.");
    if (
      !(file instanceof File) ||
      !["design", "receipt", "proof"].includes(String(purpose))
    )
      throw new HttpError(400, "راجع البيانات وحاول تاني.");
    return json(
      await storeUpload(
        file,
        purpose as "design" | "receipt" | "proof",
        purpose === "proof" ? digest((await staff("orders")).id) : identity,
      ),
      201,
    );
  });
}
