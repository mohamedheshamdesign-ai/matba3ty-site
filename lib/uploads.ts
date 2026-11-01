import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

const configuredMb = Number(process.env.MAX_UPLOAD_MB);
const MAX_UPLOAD_MB =
  Number.isFinite(configuredMb) && configuredMb >= 1 && configuredMb <= 100
    ? Math.trunc(configuredMb)
    : 15;

export const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;
export const MAX_FILES_PER_UPLOAD = 3;

const ALLOWED: Record<
  string,
  { mime: string[]; signatures: string[] }
> = {
  ".pdf": { mime: ["application/pdf"], signatures: ["25504446"] },
  ".ai": {
    mime: ["application/postscript", "application/pdf", "application/illustrator"],
    signatures: ["25504446", "252150532d41646f6265"],
  },
  ".eps": {
    mime: ["application/postscript", "application/eps"],
    signatures: ["252150532d41646f6265", "c5d0d3c6", "25504446"],
  },
  ".psd": { mime: ["image/vnd.adobe.photoshop"], signatures: ["38425053"] },
  ".png": { mime: ["image/png"], signatures: ["89504e47"] },
  ".jpg": { mime: ["image/jpeg"], signatures: ["ffd8ff"] },
  ".jpeg": { mime: ["image/jpeg"], signatures: ["ffd8ff"] },
  ".tif": {
    mime: ["image/tiff"],
    signatures: ["49492a00", "4d4d002a"],
  },
  ".tiff": {
    mime: ["image/tiff"],
    signatures: ["49492a00", "4d4d002a"],
  },
  ".zip": {
    mime: [
      "application/zip",
      "application/x-zip-compressed",
      "application/octet-stream",
    ],
    signatures: ["504b0304", "504b0506", "504b0708"],
  },
  ".rar": {
    mime: ["application/vnd.rar", "application/x-rar-compressed", "application/octet-stream"],
    signatures: ["52617221"],
  },
  ".cdr": { mime: ["application/cdr", "application/octet-stream"], signatures: ["52494646"] },
};

export type SavedUpload = {
  originalName: string;
  storedName: string;
  mime: string;
  size: number;
  sha256: string;
};

export type UploadError = { error: string };

export function getUploadDir(): string {
  const configured = process.env.UPLOAD_DIR?.trim();
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.join(/* turbopackIgnore: true */ process.cwd(), configured);
  }
  return path.join(/* turbopackIgnore: true */ process.cwd(), "var", "uploads");
}

function extensionOf(name: string): string {
  const index = name.lastIndexOf(".");
  return index >= 0 ? name.slice(index).toLowerCase() : "";
}

function isUploadError(value: SavedUpload | UploadError): value is UploadError {
  return "error" in value;
}

export async function saveUpload(file: File): Promise<SavedUpload | UploadError> {
  if (!file || file.size === 0) return { error: "الملف فارغ" };
  if (file.size > MAX_UPLOAD_BYTES) {
    return { error: `حجم الملف أكبر من ${MAX_UPLOAD_MB} ميجابايت` };
  }
  const originalName = (file.name || "file").slice(0, 180);
  const ext = extensionOf(originalName);
  const rules = ALLOWED[ext];
  if (!rules) {
    return {
      error: "نوع الملف غير مدعوم. المسموح: PDF, AI, EPS, PSD, PNG, JPG, TIFF, ZIP, RAR, CDR",
    };
  }
  const mime = (file.type || "").toLowerCase();
  if (mime && !rules.mime.includes(mime)) {
    return { error: "نوع الملف لا يطابق امتداده" };
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const header = Buffer.from(bytes.slice(0, 8)).toString("hex");
  const signatureOk = rules.signatures.some((signature) =>
    header.startsWith(signature),
  );
  if (!signatureOk) {
    return { error: "محتوى الملف لا يطابق نوعه. أعد تصدير الملف وحاول مرة أخرى" };
  }

  const storedName = `${crypto.randomUUID()}${ext}`;
  const dir = getUploadDir();
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(/* turbopackIgnore: true */ dir, storedName), bytes, {
    mode: 0o600,
  });

  return {
    originalName,
    storedName,
    mime: mime || rules.mime[0],
    size: bytes.length,
    sha256: crypto.createHash("sha256").update(bytes).digest("hex"),
  };
}

export async function saveUploads(
  files: File[],
): Promise<{ saved: SavedUpload[] } | UploadError> {
  const filtered = files.filter((file) => file && file.size > 0);
  if (filtered.length === 0) return { saved: [] };
  if (filtered.length > MAX_FILES_PER_UPLOAD) {
    return { error: `يمكن رفع ${MAX_FILES_PER_UPLOAD} ملفات كحد أقصى` };
  }
  const saved: SavedUpload[] = [];
  for (const file of filtered) {
    const result = await saveUpload(file);
    if (isUploadError(result)) {
      await Promise.all(
        saved.map((item) =>
          fs.unlink(uploadPath(item.storedName)).catch(() => undefined),
        ),
      );
      return result;
    }
    saved.push(result);
  }
  return { saved };
}

export function uploadPath(storedName: string): string {
  return path.join(/* turbopackIgnore: true */ getUploadDir(), path.basename(storedName));
}

export function isAllowedUploadName(name: string): boolean {
  return /^[0-9a-f-]{36}\.[a-z0-9]+$/i.test(name);
}
