import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { audit, isDemo, mutate, supabase, type Upload } from "./storage";
import { HttpError } from "./security";
import { isPrelaunch } from "./prelaunch";

export function validateFile(
  name: string,
  bytes: Buffer,
  purpose: Upload["purpose"],
) {
  const extension = name.split(".").pop()?.toLowerCase();
  if (bytes.length < 8 || bytes.length > 20 * 1024 * 1024)
    throw new HttpError(400, "راجع البيانات وحاول تاني.");
  const pdf = bytes.subarray(0, 5).toString() === "%PDF-";
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const png = bytes
    .subarray(0, 8)
    .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const psd = bytes.subarray(0, 4).toString() === "8BPS";
  const postscript = bytes.subarray(0, 4).toString() === "%!PS";
  const mime =
    extension === "pdf" && pdf
      ? "application/pdf"
      : ["jpg", "jpeg"].includes(extension || "") && jpeg
        ? "image/jpeg"
        : extension === "png" && png
          ? "image/png"
          : extension === "psd" && psd
            ? "image/vnd.adobe.photoshop"
            : extension === "ai" && (pdf || postscript)
              ? "application/postscript"
              : null;
  if (
    !mime ||
    (purpose !== "design" &&
      !["application/pdf", "image/png", "image/jpeg"].includes(mime))
  )
    throw new HttpError(400, "راجع البيانات وحاول تاني.");
  if (
    (pdf || postscript) &&
    /\/(JavaScript|JS|Launch|EmbeddedFile)\b/.test(bytes.toString("latin1"))
  )
    throw new HttpError(400, "راجع البيانات وحاول تاني.");
  return mime;
}
export async function storeUpload(
  file: File,
  purpose: Upload["purpose"],
  sessionHash: string,
) {
  if (file.size > 20 * 1024 * 1024)
    throw new HttpError(400, "راجع البيانات وحاول تاني.");
  const bytes = Buffer.from(await file.arrayBuffer());
  const mime = validateFile(file.name, bytes, purpose);
  const id = randomUUID();
  const location = `${sessionHash}/${id}`;
  if (isDemo()) {
    await mkdir(path.join(process.cwd(), ".data", sessionHash), {
      recursive: true,
    });
    await writeFile(path.join(process.cwd(), ".data", location), bytes, {
      mode: 0o600,
    });
  } else {
    const { error } = await supabase()
      .storage.from("private-designs")
      .upload(location, bytes, {
        contentType: "application/octet-stream",
        upsert: false,
      });
    if (error) throw new HttpError(503, "راجع البيانات وحاول تاني.");
  }
  const record: Upload = {
    ...(isPrelaunch() && { prelaunch: true as const }),
    id,
    sessionHash,
    name: file.name.replace(/[^\p{L}\p{N} ._-]/gu, "_").slice(0, 120),
    size: bytes.length,
    mime,
    purpose,
    path: location,
    createdAt: new Date().toISOString(),
  };
  await mutate((state) => {
    state.uploads.push(record);
    audit(state, "guest", "file.uploaded", id);
  });
  return { id, name: record.name, size: record.size };
}
export async function download(file: Upload) {
  if (isDemo())
    return {
      bytes: await readFile(path.join(process.cwd(), ".data", file.path)),
    };
  const { data, error } = await supabase()
    .storage.from("private-designs")
    .createSignedUrl(file.path, 60, { download: file.name });
  if (error || !data) throw new HttpError(503, "راجع البيانات وحاول تاني.");
  return { url: data.signedUrl };
}

export const chunkSize = 1024 * 1024;
export async function savePart(
  identity: string,
  hash: string,
  index: number,
  file: File,
) {
  const location = `${identity}/parts/${hash}/${index}`;
  const bytes = Buffer.from(await file.arrayBuffer());
  if (isDemo()) {
    const target = path.join(process.cwd(), ".data", location);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, bytes, { mode: 0o600 });
  } else {
    const { error } = await supabase()
      .storage.from("private-designs")
      .upload(location, bytes, {
        contentType: "application/octet-stream",
        upsert: true,
      });
    if (error) throw new HttpError(503, "أعد اختيار الملف لاستكمال الرفع.");
  }
}
export async function assemble(
  identity: string,
  hash: string,
  size: number,
  name: string,
) {
  const parts: Uint8Array<ArrayBuffer>[] = [];
  for (let i = 0; i < Math.ceil(size / chunkSize); i++) {
    const location = `${identity}/parts/${hash}/${i}`;
    const part = isDemo()
      ? await readFile(path.join(process.cwd(), ".data", location)).catch(
          () => null,
        )
      : (await supabase().storage.from("private-designs").download(location))
          .data;
    if (!part)
      throw new HttpError(409, "أعد اختيار الملف لرفع الأجزاء الناقصة.");
    parts.push(
      new Uint8Array(Buffer.isBuffer(part) ? part : await part.arrayBuffer()),
    );
  }
  const bytes = Buffer.concat(parts);
  if (
    bytes.length !== size ||
    createHash("sha256").update(bytes).digest("hex") !== hash
  )
    throw new HttpError(409, "اختار نفس الملف من جديد.");
  return new File(parts, name);
}
