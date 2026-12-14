import { handle, json } from "@/lib/http";
import { guardOrigin, HttpError, rateLimit, session } from "@/lib/security";
import { storeUpload } from "@/lib/uploads";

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
    if (
      !(file instanceof File) ||
      !["design", "receipt"].includes(String(purpose))
    )
      throw new HttpError(400, "راجع البيانات وحاول تاني.");
    return json(
      await storeUpload(file, purpose as "design" | "receipt", identity),
      201,
    );
  });
}
