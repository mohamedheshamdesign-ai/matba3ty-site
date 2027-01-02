import { handle, json } from "@/lib/http";
import { guardOrigin, HttpError, rateLimit, staff } from "@/lib/security";
import { saveStoreMedia, saveStoreVideo } from "@/lib/store-media";

const maxBytes = 3 * 1024 * 1024;

async function readImage(request: Request) {
  const length = request.headers.get("content-length");
  if (length !== null && !/^\d+$/.test(length))
    throw new HttpError(400, "راجع حجم الصورة.");
  const limit = length === null ? maxBytes : Number(length);
  if (limit > maxBytes)
    throw new HttpError(413, "حجم الصورة أكبر من 3 ميجابايت.");
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, "اختار صورة للرفع.");

  const bytes = Buffer.alloc(limit);
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (size + value.byteLength > limit) {
      await reader.cancel();
      throw new HttpError(413, "حجم الصورة أكبر من المسموح.");
    }
    bytes.set(value, size);
    size += value.byteLength;
  }
  if (!size || (length !== null && size !== limit))
    throw new HttpError(400, "رفع الصورة ما اكتملش. حاول تاني.");
  return bytes.subarray(0, size);
}

export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const scopes = new URL(request.url).searchParams.getAll("scope");
    const scope = scopes[0];
    if (scopes.length !== 1 || (scope !== "catalog" && scope !== "settings"))
      throw new HttpError(400, "اختار قسم الصورة.");
    const actor = await staff(scope);
    await rateLimit("store-media", 30, 60, actor.id);
    const mime = request.headers
      .get("content-type")
      ?.split(";")[0]
      .trim()
      .toLowerCase();
    if (!mime || !["image/jpeg", "image/png", "image/webp", "image/gif", "video/mp4", "video/webm"].includes(mime))
      throw new HttpError(415, "اختار صورة JPEG أو PNG أو WebP، أو فيديو MP4 أو WebM.");
    const params = new URL(request.url).searchParams;
    if (mime === "image/gif" && params.get("kind") !== "choice")
      throw new HttpError(415, "الـGIF لصور الاختيارات بس. اختار صورة JPEG أو PNG أو WebP.");
    const bytes = await readImage(request);
    if (mime.startsWith("video/")) {
      if (scope !== "catalog")
        throw new HttpError(400, "الفيديو للمنتجات بس.");
      const slug = (new URL(request.url).searchParams.get("slug") ?? "").slice(0, 70);
      const name = (new URL(request.url).searchParams.get("name") ?? "").slice(0, 120);
      const saved = await saveStoreVideo(actor, bytes, mime, {
        slug: /^[a-z0-9-]{1,70}$/.test(slug) ? slug : undefined,
        name: name || undefined,
      });
      return json({ id: saved.id, alt: saved.alt, filename: saved.filename, url: `/api/v1/media/${saved.id}` }, saved.created ? 201 : 200);
    }
    const slug = (params.get("slug") ?? "").slice(0, 70);
    const name = (params.get("name") ?? "").slice(0, 120);
    const kindParam = params.get("kind");
    const kind = kindParam === "detail" || kindParam === "size" || kindParam === "extra" || kindParam === "choice"
      ? kindParam : "main";
    const { id, created, alt, filename } = await saveStoreMedia(actor, scope, bytes, mime, {
      slug: /^[a-z0-9-]{1,70}$/.test(slug) ? slug : undefined,
      name: name || undefined,
      kind,
    });
    return json({ id, alt, filename }, created ? 201 : 200);
  });
}
